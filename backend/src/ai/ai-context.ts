import type { Logger } from '@nestjs/common';
import type OpenAI from 'openai';

export interface AiContext {
  openai: OpenAI | null;
  logger: Logger;
  textModel: string;
  visionModel: string;
}
