import { PrismaRepository } from '@api/repository/repository.service';
import { WAMonitoringService } from '@api/services/monitor.service';
import { Integration } from '@api/types/wa.types';
import { ConfigService } from '@config/env.config';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { GeminiBot, GeminiSetting, IntegrationSession } from '@prisma/client';

import { BaseChatbotService } from '../../base-chatbot.service';

export class GeminiService extends BaseChatbotService<GeminiBot, GeminiSetting> {
  protected client: GoogleGenerativeAI;

  constructor(waMonitor: WAMonitoringService, prismaRepository: PrismaRepository, configService: ConfigService) {
    super(waMonitor, prismaRepository, 'GeminiService', configService);
  }

  protected getBotType(): string {
    return 'gemini';
  }

  protected initClient(apiKey: string) {
    this.client = new GoogleGenerativeAI(apiKey);
    return this.client;
  }

  protected async sendMessageToBot(
    instance: any,
    session: IntegrationSession,
    settings: GeminiSetting,
    geminiBot: GeminiBot,
    remoteJid: string,
    pushName: string,
    content: string,
    msg?: any,
  ): Promise<void> {
    this.logger.log(`Sending message to bot for remoteJid: ${remoteJid}, bot type: Gemini`);

    if (!this.client) {
      this.logger.log('Client not initialized, initializing now');
      let apiKey: string;

      if (geminiBot.geminiCredsId) {
        const creds = await this.prismaRepository.geminiCreds.findUnique({
          where: { id: geminiBot.geminiCredsId },
        });
        if (creds) {
          apiKey = creds.apiKey;
        } else {
          this.logger.warn(`Gemini credentials not found for ID: ${geminiBot.geminiCredsId}. Trying global key.`);
        }
      }

      if (!apiKey) {
        apiKey = this.configService.get<any>('GEMINI')?.API_KEY_GLOBAL;
      }

      if (!apiKey) {
        this.logger.error('Gemini API Key not found in credentials or global environment');
        return;
      }

      this.initClient(apiKey);
    }

    try {
      const modelName = geminiBot.model || 'gemini-1.5-flash';
      const systemInstruction = geminiBot.systemMessages ? (geminiBot.systemMessages as any).join('\n') : undefined;

      const model = this.client.getGenerativeModel({
        model: modelName,
        systemInstruction: systemInstruction,
        generationConfig: {
          maxOutputTokens: geminiBot.maxTokens || 1000,
          temperature: geminiBot.temperature || 0.7,
          topP: geminiBot.topP,
          topK: geminiBot.topK,
        },
      });

      // Get Conversation History
      const history = await this.getHistory(session);

      const chat = model.startChat({
        history: history,
      });

      if (instance.integration === Integration.WHATSAPP_BAILEYS) {
        await instance.client.presenceSubscribe(remoteJid);
        await instance.client.sendPresenceUpdate('composing', remoteJid);
      }

      // Handle images if present
      let result;
      if (this.isImageMessage(content) && msg) {
        // Simplification: For now just send text, fixing multi-modal next
        // Gemini supports inline data parts.
        // TODO: Implement image handling
        result = await chat.sendMessage(content);
      } else {
        result = await chat.sendMessage(content);
      }

      const response = result.response.text();
      this.logger.log(`Received response from Gemini: ${response.substring(0, 50)}...`);

      if (instance.integration === Integration.WHATSAPP_BAILEYS) {
        await instance.client.sendPresenceUpdate('paused', remoteJid);
      }

      // Send response to WhatsApp
      await this.sendMessageWhatsApp(instance, remoteJid, response, settings, true);

      // Update Session with new History
      await this.updateHistory(session, content, response);
    } catch (error) {
      this.logger.error(`Error in sendMessageToBot: ${error.message || JSON.stringify(error)}`);
      return;
    }
  }

  private async getHistory(session: IntegrationSession): Promise<any[]> {
    if (!session.context) return [];

    try {
      const context = typeof session.context === 'string' ? JSON.parse(session.context) : session.context;
      const history = context.history || [];

      // Convert to Gemini format
      return history.map((msg: any) => ({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: msg.content }],
      }));
    } catch (e) {
      this.logger.error(`Error parsing history: ${e}`);
      return [];
    }
  }

  private async updateHistory(session: IntegrationSession, userMsg: string, modelMsg: string) {
    let context: any = {};
    if (session.context) {
      context = typeof session.context === 'string' ? JSON.parse(session.context) : session.context;
    }
    const history = context.history || [];

    history.push({ role: 'user', content: userMsg });
    history.push({ role: 'assistant', content: modelMsg });

    // Limit history
    const limitedHistory = history.slice(-20); // Keep last 20 turns

    await this.prismaRepository.integrationSession.update({
      where: { id: session.id },
      data: {
        context: JSON.stringify({ history: limitedHistory }),
        status: 'opened', // Refresh status
        awaitUser: true,
      },
    });
  }

  // Override process to allow specific initialization if needed, generally BaseChatbotService process is fine
  // but OpenaiService had specific logic for audio.
}
