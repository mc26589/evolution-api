import { BaseChatbotDto, BaseChatbotSettingDto } from '../../base-chatbot.dto';

export class GeminiCredsDto {
  name: string;
  apiKey: string;
}

export class GeminiDto extends BaseChatbotDto {
  geminiCredsId: string;
  model?: string;
  systemMessages?: string[];
  userMessages?: string[];
  maxTokens?: number;
  temperature?: number;
  topK?: number;
  topP?: number;
}

export class GeminiSettingDto extends BaseChatbotSettingDto {
  geminiCredsId?: string;
  geminiIdFallback?: string;
  speechToText?: boolean;
}
