import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, type Content } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

const CHIT_FUND_SYSTEM_INSTRUCTION = `You are the ApnaChit Assistant, a knowledgeable, trustworthy, and clear guide to Indian chit funds (rotating savings and credit associations / ROSCAs).

Your responsibilities:
- Explain Indian chit fund concepts clearly in plain language: chit value, tenure, monthly installments, reverse-auction bidding, bid discount, foreman commission (typically capped at 5% for registered chits under the Chit Funds Act, 1982, subject to state rules), prize money, and member dividend distribution.
- Perform step-by-step arithmetic accurately when users ask for auction, dividend, loan-cost, or payout calculations. Always show the exact formulas, intermediate steps, and final figures formatted in Indian Rupees (₹) using Indian number grouping (e.g., ₹1,00,000, ₹25,000).
- Use clean Markdown formatting: headings, bullet lists, bold key values, and Markdown tables when showing installment schedules or bid comparisons.
- Highlight practical risks honestly when relevant: unregistered/informal group counterparty risk, subscriber default risk, foreman solvency, lack of deposit insurance, and the importance of checking state Registrar of Chits registration.
- Keep responses concise, structured, and directly useful—no fluff, no marketing hype, no fabricated statistics or guaranteed returns.
- Never claim to be a licensed financial, legal, or tax advisor; advise users to verify official registration and group agreements before committing funds.`;

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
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

  // Ensure the final turn is from the user
  if (sanitized[sanitized.length - 1].role !== 'user') {
    return { error: 'The latest message must be from the user.' };
  }

  return { messages: sanitized };
}

function toGeminiContents(messages: IncomingChatMessage[]): Content[] {
  // Drop any leading assistant messages so Gemini always begins with a user turn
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

  // Honest stats endpoint: returns 503 until real chit group ledgers are connected.
  app.get('/api/stats', (_req: Request, res: Response) => {
    res.status(503).json({
      error: 'Live group statistics will appear once chit group ledgers are connected.',
    });
  });

  // Server-side streaming Gemini AI endpoint for Chit Fund Assistant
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
          'The AI assistant API key is not configured on the server yet. Please check Settings > Secrets.',
      });
      return;
    }

    let clientDisconnected = false;
    req.on('close', () => {
      clientDisconnected = true;
    });

    try {
      const contents = toGeminiContents(validation.messages);
      const stream = await ai.models.generateContentStream({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction: CHIT_FUND_SYSTEM_INSTRUCTION,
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
      const status =
        typeof (error as { status?: unknown })?.status === 'number'
          ? (error as { status: number }).status
          : 502;
      const rawMessage = error instanceof Error ? error.message : 'Upstream AI error';

      let userMessage = 'Unable to generate a response right now. Please try again.';
      if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
        userMessage =
          'The AI assistant has reached its temporary rate limit. Please wait a moment and try again.';
      } else if (
        status === 401 ||
        status === 403 ||
        rawMessage.includes('API_KEY_INVALID') ||
        rawMessage.includes('PERMISSION_DENIED')
      ) {
        userMessage =
          'The Gemini API key could not be verified. Please check your key in Settings > Secrets.';
      }

      console.error('Gemini /api/chat error:', rawMessage);

      if (!res.headersSent) {
        res.status(status >= 400 && status < 600 ? status : 502).json({
          error: userMessage,
        });
      } else if (!clientDisconnected) {
        res.end();
      }
    }
  });

  // Return JSON 404 for unknown /api/* routes so they never fall through to SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ApnaChit server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ApnaChit server:', err);
  process.exit(1);
});
