import type {
  ChatCompletion,
  ChatCompletionCreateParamsNonStreaming,
} from 'openai/resources/chat/completions';
import type { AiContext } from './ai-context';
import { SYSTEM_PROMPTS } from './prompts';
import { isUnknownObject, parseJson, type UnknownObject } from './ai-response';

interface ClassificationResult {
  category: string;
  c?: string; // AI short form
  rule: number;
  r?: number; // AI short form
  icon: string;
  i?: string; // AI short form
  cleanName?: string;
  n?: string; // AI short form for cleanName
  confidence?: number;
}

export type ClassificationMap = { [key: string]: ClassificationResult };

export type CleanDescriptionsMap = { [key: string]: string };

export async function classifyTransactions(
  { openai, logger, textModel }: AiContext,
  descriptions: string[],
  categories: string[] = [],
): Promise<ClassificationMap> {
  if (!openai || descriptions.length === 0) {
    return fallbackClassification(descriptions);
  }

  const prompt = `${SYSTEM_PROMPTS.CLASSIFIER(categories)}\n\nDados:\n${JSON.stringify(descriptions)}`;

  try {
    logger.log(
      `OpenRouter: Classificando ${descriptions.length} transações...`,
    );

    const request: ChatCompletionCreateParamsNonStreaming = {
      model: textModel,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
    };

    const response: ChatCompletion =
      await openai.chat.completions.create(request);

    const responseText = response.choices[0]?.message?.content || '{}';

    // Tenta limpar possíveis marcações de markdown do JSON
    const cleanJson = responseText.replace(/```json|```/g, '').trim();
    const rawData = parseJson(cleanJson);

    // Algumas IAs podem envolver o resultado em uma chave "transactions" ou similar
    const dataToProcess = extractClassificationSource(rawData);

    const parsedData: ClassificationMap = {};
    for (const [key, value] of Object.entries(dataToProcess)) {
      const classification = toClassificationResult(value);
      if (classification) {
        parsedData[key] = classification;
      }
    }

    return parsedData;
  } catch (error: unknown) {
    if (error instanceof Error) {
      logger.error(
        'Erro na API do OpenRouter ao classificar. Usando fallback.',
        error.stack ?? error.message,
      );
    } else {
      logger.error(
        'Erro na API do OpenRouter ao classificar. Usando fallback.',
        String(error),
      );
    }
    return fallbackClassification(descriptions);
  }
}

export async function cleanDescriptions(
  { openai, logger, textModel }: AiContext,
  descriptions: string[],
): Promise<CleanDescriptionsMap> {
  if (!openai || descriptions.length === 0) {
    return {};
  }

  try {
    logger.log('OpenRouter: Limpando nomes de transações...');

    const request: ChatCompletionCreateParamsNonStreaming = {
      model: textModel,
      messages: [
        {
          role: 'user',
          content: `${SYSTEM_PROMPTS.CLEANER}\n\nDADOS:\n${JSON.stringify(descriptions)}`,
        },
      ],
      response_format: { type: 'json_object' },
    };

    const response: ChatCompletion =
      await openai.chat.completions.create(request);

    const responseText = response.choices[0]?.message?.content || '{}';
    return parseStringMap(responseText);
  } catch (error: unknown) {
    if (error instanceof Error) {
      logger.error(
        'Erro ao limpar descrições via OpenRouter:',
        error.stack ?? error.message,
      );
    } else {
      logger.error('Erro ao limpar descrições via OpenRouter:', String(error));
    }
    return {};
  }
}

function parseStringMap(rawData: unknown): CleanDescriptionsMap {
  if (!isUnknownObject(rawData)) {
    return {};
  }

  const result: CleanDescriptionsMap = {};
  for (const [key, value] of Object.entries(rawData)) {
    if (typeof value === 'string') {
      result[key] = value;
    }
  }

  return result;
}

function extractClassificationSource(
  rawData: unknown,
): UnknownObject | readonly unknown[] {
  if (Array.isArray(rawData)) {
    return rawData as readonly unknown[];
  }

  if (!isUnknownObject(rawData)) {
    return {};
  }

  const transactions = rawData.transactions;
  if (Array.isArray(transactions)) {
    return transactions as readonly unknown[];
  }
  if (isUnknownObject(transactions)) {
    return transactions;
  }

  const classifications = rawData.classifications;
  if (Array.isArray(classifications)) {
    return classifications as readonly unknown[];
  }
  if (isUnknownObject(classifications)) {
    return classifications;
  }

  return rawData;
}

function toClassificationResult(value: unknown): ClassificationResult | null {
  if (!isUnknownObject(value)) {
    return null;
  }

  const category =
    typeof value.c === 'string'
      ? value.c
      : typeof value.category === 'string'
        ? value.category
        : 'Outros';
  const rule =
    typeof value.r === 'number'
      ? value.r
      : typeof value.rule === 'number'
        ? value.rule
        : 30;
  const icon =
    typeof value.i === 'string'
      ? value.i
      : typeof value.icon === 'string'
        ? value.icon
        : '🏷️';
  const cleanName =
    typeof value.n === 'string'
      ? value.n
      : typeof value.cleanName === 'string'
        ? value.cleanName
        : undefined;
  const confidence =
    typeof value.confidence === 'number' ? value.confidence : undefined;

  const classification: ClassificationResult = {
    category,
    rule,
    icon,
  };

  if (cleanName !== undefined) {
    classification.cleanName = cleanName;
  }

  if (confidence !== undefined) {
    classification.confidence = confidence;
  }

  return classification;
}

function fallbackClassification(descriptions: string[]): ClassificationMap {
  const result: ClassificationMap = {};
  for (const desc of descriptions) {
    result[desc] = { category: 'Outros', rule: 30, icon: '🏷️' };
  }
  return result;
}
