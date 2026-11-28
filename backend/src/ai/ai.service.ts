import { Injectable, Logger } from '@nestjs/common';
import OpenAI from 'openai';
import type { AiContext } from './ai-context';
import {
  classifyTransactions,
  cleanDescriptions,
  type ClassificationMap,
  type CleanDescriptionsMap,
} from './transaction-classification';
import {
  chat,
  findRecurringSubscriptions,
  getFinancialInsights,
  getSpendingForecast,
  type InsightsInput,
} from './financial-assistance';
import {
  extractFromOcrText,
  extractFromReceipt,
  type ReceiptExtractionResult,
} from './receipt-extraction';

export type {
  ReceiptErrorType,
  ReceiptExtractionResult,
  ReceiptTransaction,
} from './receipt-extraction';

type HeaderMap = Record<string, string>;

@Injectable()
export class AiService {
  private readonly context: AiContext = {
    openai: null,
    logger: new Logger(AiService.name),
    textModel: process.env.AI_TEXT_MODEL || 'openai/gpt-4o-mini',
    visionModel: process.env.AI_VISION_MODEL || 'openai/gpt-4o-mini',
  };

  constructor() {
    // Prioridade: AI_API_KEY > OPENROUTER_API_KEY
    const apiKey = process.env.AI_API_KEY || process.env.OPENROUTER_API_KEY;
    const baseURL = process.env.AI_BASE_URL || 'https://openrouter.ai/api/v1';

    if (apiKey) {
      const isZen = baseURL.includes('opencode.ai');
      const headers: HeaderMap = {};
      if (!isZen) {
        headers['HTTP-Referer'] = 'https://finanzaai.tech';
        headers['X-Title'] = 'Finanza AI';
      }

      this.context.openai = new OpenAI({
        apiKey,
        baseURL,
        timeout: 60000,
        defaultHeaders: headers,
      });
      this.context.logger.log(
        `${isZen ? 'ZEN' : 'OpenRouter'} Service inicializado. Timeout: 60s. Models: ${this.context.textModel} | ${this.context.visionModel}`,
      );
    } else {
      this.context.logger.warn(
        'AI_API_KEY / OPENROUTER_API_KEY não configurada. Serviço AI rodará em modo Fallback (Desativado).',
      );
    }
  }

  classifyTransactions(
    descriptions: string[],
    categories: string[] = [],
  ): Promise<ClassificationMap> {
    return classifyTransactions(this.context, descriptions, categories);
  }

  /** @deprecated Use classifyTransactions(), que inclui cleanName. */
  cleanDescriptions(descriptions: string[]): Promise<CleanDescriptionsMap> {
    return cleanDescriptions(this.context, descriptions);
  }

  getFinancialInsights(summary: InsightsInput): Promise<string> {
    return getFinancialInsights(this.context, summary);
  }

  chat(message: string, profile: InsightsInput): Promise<string> {
    return chat(this.context, message, profile);
  }

  getSpendingForecast(historicalData: InsightsInput): Promise<string> {
    return getSpendingForecast(this.context, historicalData);
  }

  findRecurringSubscriptions(
    recentTransactions: InsightsInput,
  ): Promise<string> {
    return findRecurringSubscriptions(this.context, recentTransactions);
  }

  extractFromReceipt(
    fileBase64: string,
    mimeType: string,
    categories: string[] = [],
  ): Promise<ReceiptExtractionResult> {
    return extractFromReceipt(this.context, fileBase64, mimeType, categories);
  }

  extractFromOcrText(
    ocrText: string,
    categories: string[] = [],
  ): Promise<ReceiptExtractionResult> {
    return extractFromOcrText(this.context, ocrText, categories);
  }
}
