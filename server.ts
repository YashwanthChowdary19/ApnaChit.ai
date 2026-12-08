import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, type Content } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const GEMINI_FLASH_MODEL = 'gemini-4-hydrogen';

const APNA_CHIT_SYSTEM_INSTRUCTION =
  "You are ApnaChit Assistant, a helpful, accurate, and friendly guide for chit funds in India. Help users understand how chit funds work (subscription, auction/bid, discount, dividend, foreman commission, payout order), perform calculations step by step, and manage groups. Use ₹ and Indian number formatting. Show formulas and assumptions clearly. Keep answers concise and well structured. You are not a licensed financial or legal advisor. For legal or regulatory questions, mention the Chit Funds Act, 1982 and recommend verifying with a registered foreman or a professional. If you don't know something, say so.";

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface IncomingChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

function validateChatMessages(body: unknown): {
  messages?: IncomingChatMessage[];
  error?: string;
} {
  if (!body || typeof body !== 'object') {
    return { error: 'Request body must be a JSON object.' };
  }

  const rawMessages = (body as { messages?: unknown }).messages;
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
    return { error: 'At least one message is required.' };
  }

  if (rawMessages.length > 50) {
    return { error: 'Conversation history is too long. Please start a new chat.' };
  }

  const sanitized: IncomingChatMessage[] = [];
  for (const item of rawMessages) {
    if (!item || typeof item !== 'object') {
      return { error: 'Each message must be an object with role and content.' };
    }
    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;

    if (role !== 'user' && role !== 'assistant') {
      return { error: 'Message role must be "user" or "assistant".' };
    }
    if (typeof content !== 'string' || content.trim().length === 0) {
      return { error: 'Message content must be a non-empty string.' };
    }
    if (content.length > 12000) {
      return { error: 'Message exceeds the maximum allowed length of 12,000 characters.' };
    }

    sanitized.push({ role, content: content.trim() });
  }

  if (sanitized[sanitized.length - 1].role !== 'user') {
    return { error: 'The latest message must be from the user.' };
  }

  return { messages: sanitized };
}

function toGeminiContents(messages: IncomingChatMessage[]): Content[] {
  const firstUserIndex = messages.findIndex((m) => m.role === 'user');
  const trimmed = firstUserIndex >= 0 ? messages.slice(firstUserIndex) : messages;

  return trimmed.map((msg) => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.content }],
  }));
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/stats', (_req: Request, res: Response) => {
    res.status(503).json({
      error: 'Live group statistics will appear once chit group ledgers are connected.',
    });
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    const validation = validateChatMessages(req.body);
    if (validation.error || !validation.messages) {
      res.status(400).json({ error: validation.error ?? 'Invalid request payload.' });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured yet. Please check your key in Settings > Secrets.',
      });
      return;
    }

    const upstreamAbort = new AbortController();
    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        upstreamAbort.abort();
      }
    });

    try {
      const contents = toGeminiContents(validation.messages);
      const stream = await ai.models.generateContentStream({
        model: GEMINI_FLASH_MODEL,
        contents,
        config: {
          systemInstruction: APNA_CHIT_SYSTEM_INSTRUCTION,
          abortSignal: upstreamAbort.signal,
        },
      });

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      let emittedAnyText = false;
      for await (const chunk of stream) {
        if (clientDisconnected) {
          break;
        }
        const text = chunk.text;
        if (typeof text === 'string' && text.length > 0) {
          emittedAnyText = true;
          res.write(`data: ${JSON.stringify({ delta: text })}\n\n`);
        }
      }

      if (!clientDisconnected) {
        if (!emittedAnyText) {
          res.write(
            `data: ${JSON.stringify({
              error: 'No response was generated. Please try rephrasing your question.',
            })}\n\n`
          );
        }
        res.write('data: [DONE]\n\n');
        res.end();
      }
    } catch (error: unknown) {
      if (clientDisconnected || upstreamAbort.signal.aborted) {
        if (!res.writableEnded) {
          res.end();
        }
        return;
      }

      const status =
        typeof (error as { status?: unknown })?.status === 'number'
          ? (error as { status: number }).status
          : 502;
      const rawMessage = error instanceof Error ? error.message : 'Upstream AI error';
      const upper = rawMessage.toUpperCase();

      let userMessage = 'Unable to generate a response right now. Please try again.';
      if (status === 429 || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('RATE LIMIT')) {
        userMessage =
          'Rate limit reached. Please wait a moment and retry your message.';
      } else if (
        status === 401 ||
        status === 403 ||
        upper.includes('API_KEY_INVALID') ||
        upper.includes('PERMISSION_DENIED')
      ) {
        userMessage =
          'The Gemini API key could not be verified. Please check your key in Settings > Secrets.';
      }

      console.error('Gemini /api/chat error:', rawMessage);

      if (!res.headersSent) {
        res.status(status >= 400 && status < 600 ? status : 502).json({
          error: userMessage,
        });
      } else if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ error: userMessage })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      }
    }
  });

  // Ensure unknown /api/* paths return JSON 404 rather than SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const httpServer = http.createServer(app);

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: {
          server: httpServer,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Application build not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ApnaChit server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ApnaChit server:', err);
  process.exit(1);
});
