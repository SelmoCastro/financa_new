import type {
  ChatCompletion,
  ChatCompletionContentPart,
  ChatCompletionUserMessageParam,
  ChatCompletionCreateParamsNonStreaming,
} from 'openai/resources/chat/completions';
import type { AiContext } from './ai-context';
import { SYSTEM_PROMPTS } from './prompts';
import { isUnknownObject, parseJson } from './ai-response';

interface ReceiptContentTextPart {
  type: 'text';
  text: string;
}

interface ReceiptContentFilePart {
  type: 'file';
  file_url: { url: string };
}

interface ReceiptContentImagePart {
  type: 'image_url';
  image_url: { url: string };
}

type ReceiptContentPart =
  | ReceiptContentTextPart
  | ReceiptContentFilePart
  | ReceiptContentImagePart;

export interface ReceiptTransaction {
  date: string;
  amount: number;
  description: string;
  type: 'INCOME' | 'EXPENSE';
  suggestedCategory?: string;
  suggestedRule?: number;
  suggestedIcon?: string;
  confidence?: number;
  cnpj?: string;
}

export type ReceiptErrorType =
  | 'service_unavailable'
  | 'no_data_found'
  | 'unsupported_format'
  | 'rate_limit'
  | 'api_error'
  | 'unknown_error'
  | null;

export interface ReceiptExtractionResult {
  transactions: ReceiptTransaction[];
  error: ReceiptErrorType;
}

export async function extractFromReceipt(
  { openai, logger, visionModel }: AiContext,
  fileBase64: string,
  mimeType: string,
  categories: string[] = [],
): Promise<ReceiptExtractionResult> {
  if (!openai) {
    logger.warn('AiService: OpenRouter não disponível.');
    return { transactions: [], error: 'service_unavailable' };
  }

  try {
    logger.log(
      `OpenRouter: Processando comprovante (${mimeType}) com ${visionModel}...`,
    );

    const isPdf = mimeType === 'application/pdf';
    const contentParts: ReceiptContentPart[] = [
      {
        type: 'text',
        text: 'Extraia os dados de todas as transações encontradas neste documento:',
      },
    ];

    if (isPdf) {
      contentParts.push({
        type: 'file',
        file_url: {
          url: `data:${mimeType};base64,${fileBase64}`,
        },
      });
    } else {
      contentParts.push({
        type: 'image_url',
        image_url: {
          url: `data:${mimeType};base64,${fileBase64}`,
        },
      });
    }

    const userMessage: ChatCompletionUserMessageParam = {
      role: 'user',
      content: contentParts as unknown as string | ChatCompletionContentPart[],
    };

    const request: ChatCompletionCreateParamsNonStreaming = {
      model: visionModel,
      messages: [
        {
          role: 'system',
          content: SYSTEM_PROMPTS.VISION_EXTRACTOR(categories),
        },
        userMessage,
      ],
      response_format: { type: 'json_object' },
      max_tokens: 4096,
    };

    const response: ChatCompletion =
      await openai.chat.completions.create(request);

    const responseText = response.choices[0]?.message?.content || '{}';
    const cleanJson = responseText.replace(/```json|```/g, '').trim();
    const rawData = parseJson(cleanJson);

    const parsed = extractReceiptTransactions(rawData);

    if (parsed.length === 0) {
      return { transactions: [], error: 'no_data_found' };
    }

    return { transactions: parsed as ReceiptTransaction[], error: null };
  } catch (error: unknown) {
    const status =
      error instanceof Error
        ? (error as Error & { status?: number }).status
        : undefined;
    if (error instanceof Error) {
      logger.error(
        'Erro ao extrair via OpenRouter Vision:',
        error.stack ?? error.message,
      );
    } else {
      logger.error('Erro ao extrair via OpenRouter Vision:', String(error));
    }

    if (status === 400 || status === 422) {
      return { transactions: [], error: 'unsupported_format' };
    }
    if (status === 429) {
      return { transactions: [], error: 'rate_limit' };
    }
    if (status === 500 || status === 503) {
      return { transactions: [], error: 'api_error' };
    }

    return { transactions: [], error: 'unknown_error' };
  }
}

export async function extractFromOcrText(
  { openai, logger, textModel }: AiContext,
  ocrText: string,
  categories: string[] = [],
): Promise<ReceiptExtractionResult> {
  if (!openai) {
    return { transactions: [], error: 'service_unavailable' };
  }

  try {
    logger.log(
      `OpenRouter: Processando texto OCR (${ocrText.length} chars) com ${textModel}...`,
    );

    const prompt = `${SYSTEM_PROMPTS.OCR_EXTRACTOR(categories)}\n\nTEXTO EXTRAÍDO DO COMPROVANTE:\n${ocrText}`;

    const request: ChatCompletionCreateParamsNonStreaming = {
      model: textModel,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
      max_tokens: 4096,
    };

    const response: ChatCompletion =
      await openai.chat.completions.create(request);

    const responseText = response.choices[0]?.message?.content || '{}';
    const cleanJson = responseText.replace(/```json|```/g, '').trim();
    const rawData = parseJson(cleanJson);

    const parsed = extractReceiptTransactions(rawData);

    if (parsed.length === 0) {
      return { transactions: [], error: 'no_data_found' };
    }

    return { transactions: parsed as ReceiptTransaction[], error: null };
  } catch (error: unknown) {
    const message =
      error instanceof Error ? (error.stack ?? error.message) : String(error);
    logger.error('Erro ao extrair via OCR + IA:', message);
    return { transactions: [], error: 'unknown_error' };
  }
}

function extractReceiptTransactions(rawData: unknown): readonly unknown[] {
  if (Array.isArray(rawData)) {
    return rawData as readonly unknown[];
  }

  if (!isUnknownObject(rawData)) {
    return [];
  }

  const candidates = [
    rawData.transactions,
    rawData.data,
    rawData.items,
    rawData.results,
  ];

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate;
    }
  }

  return [];
}
