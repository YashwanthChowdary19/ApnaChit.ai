import { sendChatMessage } from './api';
import { ApiClientError, type ChatRequestMessage } from '../types/api';

export interface StreamGeminiChatOptions {
  signal?: AbortSignal;
  onChunk?: (accumulatedText: string) => void;
}

export interface StreamGeminiChatResult {
  text: string;
  stopped: boolean;
}

/**
 * Streams a multi-turn Gemini Flash response via the server-side POST /api/chat endpoint,
 * preserving full conversation history, token streaming, Stop generating cancellation,
 * and structured error states.
 */
export async function streamGeminiChat(
  messages: ChatRequestMessage[],
  options: StreamGeminiChatOptions = {}
): Promise<StreamGeminiChatResult> {
  if (options.signal?.aborted) {
    return { text: '', stopped: true };
  }

  let latestAccumulated = '';

  try {
    const finalText = await sendChatMessage(
      { messages },
      {
        signal: options.signal,
        onChunk: (accumulatedText) => {
          latestAccumulated = accumulatedText;
          options.onChunk?.(accumulatedText);
        },
      }
    );

    return { text: finalText, stopped: false };
  } catch (error) {
    if (
      options.signal?.aborted ||
      (error instanceof ApiClientError && error.code === 'ABORTED')
    ) {
      return { text: latestAccumulated, stopped: true };
    }
    throw error;
  }
}
