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
const GEMINI_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
] as const;

const APNA_CHIT_SYSTEM_INSTRUCTION =
  "You are ApnaChit Assistant, a helpful, accurate, and friendly guide for chit funds in India. Help users understand how chit funds work (subscription, auction/bid, discount, dividend, foreman commission, payout order), perform calculations step by step, and manage groups. Use ₹ and Indian number formatting. Show formulas and assumptions clearly. Keep answers concise and well structured. You are not a licensed financial or legal advisor. For legal or regulatory questions, mention the Chit Funds Act, 1982 and recommend verifying with a registered foreman or a professional. If you don't know something, say so.";

function resolveLanguageName(raw: unknown): string {
  if (typeof raw !== 'string') return 'English';
  const cleaned = raw.replace(/[\r\n\t]+/g, ' ').replace(/[^a-zA-Z\s()-]/g, '').trim().slice(0, 40);
  return cleaned || 'English';
}

function buildSystemInstruction(languageName: string): string {
  return `${APNA_CHIT_SYSTEM_INSTRUCTION}\n\nReply in ${languageName} using its native script unless the user writes in another language. If the user writes in a romanised form (for example Hinglish or Tanglish), reply in the same style. Keep numbers in ₹ with Indian grouping.`;
}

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
  if (firstUserIndex < 0) return [];

  const trimmed = messages.slice(firstUserIndex);
  const merged: Content[] = [];

  for (const msg of trimmed) {
    const role = msg.role === 'assistant' ? 'model' : 'user';
    const prev = merged[merged.length - 1];
    const prevText = prev?.parts?.[0]?.text;
    if (prev && prev.role === role && typeof prevText === 'string') {
      prev.parts = [{ text: `${prevText}\n\n${msg.content}` }];
    } else {
      merged.push({
        role,
        parts: [{ text: msg.content }],
      });
    }
  }

  return merged;
}

function scrubSecretText(text: string): string {
  let clean = text;
  const key = process.env.GEMINI_API_KEY?.trim();
  if (key) {
    clean = clean.split(key).join('[redacted]');
  }
  clean = clean.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[redacted]');
  clean = clean.replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]');
  return clean.trim();
}

function parseGeminiServerError(error: unknown): {
  status: number;
  message: string;
  details: string;
} {
  let status: number | undefined;
  let rawMessage = '';

  if (error && typeof error === 'object') {
    const errObj = error as {
      status?: unknown;
      statusCode?: unknown;
      code?: unknown;
      message?: unknown;
      error?: { code?: unknown; message?: unknown };
    };
    const candidate =
      typeof errObj.status === 'number'
        ? errObj.status
        : typeof errObj.statusCode === 'number'
          ? errObj.statusCode
          : typeof errObj.code === 'number'
            ? errObj.code
            : typeof errObj.error?.code === 'number'
              ? errObj.error.code
              : undefined;
    if (candidate && candidate >= 400 && candidate < 600) {
      status = candidate;
    }
    if (typeof errObj.error?.message === 'string' && errObj.error.message.trim()) {
      rawMessage = errObj.error.message.trim();
    } else if (typeof errObj.message === 'string' && errObj.message.trim()) {
      rawMessage = errObj.message.trim();
    }
  } else if (typeof error === 'string') {
    rawMessage = error.trim();
  }

  // @google/genai can nest JSON strings inside error.message; unwrap cleanly
  for (let depth = 0; depth < 3 && rawMessage.startsWith('{'); depth += 1) {
    try {
      const parsed = JSON.parse(rawMessage) as {
        error?: { code?: unknown; message?: unknown };
        message?: unknown;
      };
      if (!status && typeof parsed.error?.code === 'number') {
        status = parsed.error.code;
      }
      const nextMsg =
        typeof parsed.error?.message === 'string' && parsed.error.message.trim()
          ? parsed.error.message.trim()
          : typeof parsed.message === 'string' && parsed.message.trim()
            ? parsed.message.trim()
            : '';
      if (nextMsg && nextMsg !== rawMessage) {
        rawMessage = nextMsg;
      } else {
        break;
      }
    } catch {
      break;
    }
  }

  if (!status && rawMessage) {
    const match = rawMessage.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
    if (match) status = Number(match[1]);
  }

  const upper = rawMessage.toUpperCase();
  if (!status) {
    if (upper.includes('NOT_FOUND')) status = 404;
    else if (upper.includes('RESOURCE_EXHAUSTED') || upper.includes('RATE LIMIT')) status = 429;
    else if (upper.includes('API_KEY_INVALID') || upper.includes('PERMISSION_DENIED')) status = 403;
    else if (upper.includes('UNAUTHENTICATED')) status = 401;
    else if (upper.includes('INVALID_ARGUMENT')) status = 400;
    else status = 502;
  }

  let message: string;
  if (status === 400) {
    message = 'The request was invalid';
  } else if (status === 401 || status === 403) {
    message = 'The Gemini API key is missing, invalid or restricted';
  } else if (status === 404) {
    message = 'The AI model is unavailable';
  } else if (status === 429) {
    message = 'Too many requests or quota reached. Please wait and retry';
  } else if (status >= 500 && status < 600) {
    message = 'The AI service is temporarily unavailable';
  } else {
    message = 'Unable to generate a response right now. Please try again.';
  }

  const safeRaw = scrubSecretText(rawMessage || 'Upstream AI error');
  return {
    status,
    message,
    details: `${status} — ${safeRaw}`,
  };
}

/**
 * Nginx in front of the app intercepts HTTP 403, 502, 503, and 504 with HTML pages.
 * Map those wire statuses to non-intercepted JSON statuses while preserving the exact
 * upstream status code inside the JSON payload.
 */
function toNonInterceptedHttpStatus(upstreamStatus: number): number {
  if (upstreamStatus === 403) return 401;
  if (upstreamStatus === 502 || upstreamStatus === 503 || upstreamStatus === 504) {
    return 500;
  }
  return upstreamStatus >= 400 && upstreamStatus < 600 ? upstreamStatus : 500;
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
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
      res.status(400).json({
        error: 'The request was invalid',
        details: `400 — ${validation.error ?? 'Invalid request payload.'}`,
      });
      return;
    }

    const ai = createGeminiClient();
    if (!ai) {
      res.status(500).json({
        error: 'Gemini API key is not configured',
        details: '503 — GEMINI_API_KEY is not configured in Settings > Secrets',
        status: 503,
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

    const languageName = resolveLanguageName(
      (req.body as { languageName?: unknown } | undefined)?.languageName
    );
    const systemInstruction = buildSystemInstruction(languageName);

    const contents = toGeminiContents(validation.messages);
    if (contents.length === 0) {
      res.status(400).json({
        error: 'The request was invalid',
        details: '400 — No valid user messages to send',
      });
      return;
    }

    let emittedAnyText = false;

    const ensureSseHeaders = () => {
      if (!res.headersSent) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
      }
    };

    try {
      let lastError: unknown = null;

      for (const model of GEMINI_MODELS) {
        if (clientDisconnected || upstreamAbort.signal.aborted) {
          break;
        }

        try {
          const stream = await ai.models.generateContentStream({
            model,
            contents,
            config: {
              systemInstruction,
              abortSignal: upstreamAbort.signal,
            },
          });

          ensureSseHeaders();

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

          if (emittedAnyText || clientDisconnected) {
            lastError = null;
            break;
          }
        } catch (streamError) {
          if (clientDisconnected || upstreamAbort.signal.aborted) {
            if (!res.writableEnded) res.end();
            return;
          }
          if (emittedAnyText) {
            throw streamError;
          }

          lastError = streamError;
          const mappedStreamErr = parseGeminiServerError(streamError);

          // On 404 / 429 / 503 (e.g. model unavailable or experiencing high demand),
          // wait briefly and try the next fallback model rather than hammering the same one.
          if (
            mappedStreamErr.status === 404 ||
            mappedStreamErr.status === 429 ||
            mappedStreamErr.status === 503
          ) {
            console.warn(
              `Gemini model "${model}" returned ${mappedStreamErr.status}; trying fallback model if available.`
            );
            if (mappedStreamErr.status === 503 || mappedStreamErr.status === 429) {
              await sleepWithAbort(500, upstreamAbort.signal);
            }
            continue;
          }

          // For other pre-token streaming failures, retry once with non-streaming generateContent on this model.
          try {
            const fallbackResponse = await ai.models.generateContent({
              model,
              contents,
              config: {
                systemInstruction,
                abortSignal: upstreamAbort.signal,
              },
            });

            const fullText = fallbackResponse.text ?? '';
            if (fullText.trim()) {
              ensureSseHeaders();
              emittedAnyText = true;
              res.write(`data: ${JSON.stringify({ delta: fullText })}\n\n`);
              lastError = null;
              break;
            }
          } catch (nonStreamError) {
            if (clientDisconnected || upstreamAbort.signal.aborted) {
              if (!res.writableEnded) res.end();
              return;
            }
            lastError = nonStreamError;
            continue;
          }
        }
      }

      if (!emittedAnyText && lastError) {
        throw lastError;
      }

      if (!clientDisconnected) {
        ensureSseHeaders();
        if (!emittedAnyText) {
          res.write(
            `data: ${JSON.stringify({
              error: 'Unable to generate a response right now. Please try again.',
              details: 'The AI model returned an empty response.',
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

      const mapped = parseGeminiServerError(error);
      console.error('Gemini /api/chat error:', error);

      if (!res.headersSent) {
        res.status(toNonInterceptedHttpStatus(mapped.status)).json({
          error: mapped.message,
          details: mapped.details,
          status: mapped.status,
        });
      } else if (!res.writableEnded) {
        res.write(
          `data: ${JSON.stringify({
            error: mapped.message,
            details: mapped.details,
            status: mapped.status,
          })}\n\n`
        );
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
