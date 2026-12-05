import { InstanceDto } from '@api/dto/instance.dto';
import { GeminiCredsDto, GeminiDto } from '@api/integrations/chatbot/gemini/dto/gemini.dto';
import { GeminiService } from '@api/integrations/chatbot/gemini/services/gemini.service';
import { PrismaRepository } from '@api/repository/repository.service';
import { WAMonitoringService } from '@api/services/monitor.service';
import { Logger } from '@config/logger.config';
import { BadRequestException } from '@exceptions';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { GeminiBot, IntegrationSession } from '@prisma/client';

import { BaseChatbotController } from '../../base-chatbot.controller';

export class GeminiController extends BaseChatbotController<GeminiBot, GeminiDto> {
  constructor(
    private readonly geminiService: GeminiService,
    prismaRepository: PrismaRepository,
    waMonitor: WAMonitoringService,
  ) {
    super(prismaRepository, waMonitor);

    this.botRepository = this.prismaRepository.geminiBot;
    this.settingsRepository = this.prismaRepository.geminiSetting;
    this.sessionRepository = this.prismaRepository.integrationSession;
    this.credsRepository = this.prismaRepository.geminiCreds;
  }

  public readonly logger = new Logger('GeminiController');
  protected readonly integrationName = 'Gemini';

  // We need to add GEMINI to configService or just hardcode enabled for now since user wants it active
  integrationEnabled = true; // configService.get<Gemini>('GEMINI')?.ENABLED ?? true;

  botRepository: any;
  settingsRepository: any;
  sessionRepository: any;
  userMessageDebounce: { [key: string]: { message: string; timeoutId: NodeJS.Timeout } } = {};
  private client: GoogleGenerativeAI;
  private credsRepository: any;

  protected getFallbackBotId(settings: any): string | undefined {
    return settings?.geminiIdFallback;
  }

  protected getFallbackFieldName(): string {
    return 'geminiIdFallback';
  }

  protected getIntegrationType(): string {
    return 'gemini';
  }

  protected getAdditionalBotData(data: GeminiDto): Record<string, any> {
    return {
      geminiCredsId: data.geminiCredsId,
      model: data.model,
      systemMessages: data.systemMessages,
      userMessages: data.userMessages,
      maxTokens: data.maxTokens,
      temperature: data.temperature,
      topK: data.topK,
      topP: data.topP,
    };
  }

  protected getAdditionalUpdateFields(data: GeminiDto): Record<string, any> {
    return {
      geminiCredsId: data.geminiCredsId,
      model: data.model,
      systemMessages: data.systemMessages,
      userMessages: data.userMessages,
      maxTokens: data.maxTokens,
      temperature: data.temperature,
      topK: data.topK,
      topP: data.topP,
    };
  }

  protected async validateNoDuplicatesOnUpdate(botId: string, instanceId: string, data: GeminiDto): Promise<void> {
    const whereDuplication: any = {
      id: {
        not: botId,
      },
      instanceId: instanceId,
      model: data.model,
    };

    const checkDuplicate = await this.botRepository.findFirst({
      where: whereDuplication,
    });

    if (checkDuplicate) {
      throw new Error('Gemini Bot with this model already exists');
    }
  }

  public async createBot(instance: InstanceDto, data: GeminiDto) {
    if (!this.integrationEnabled) throw new BadRequestException('Gemini is disabled');

    const instanceId = await this.prismaRepository.instance
      .findFirst({
        where: {
          name: instance.instanceName,
        },
      })
      .then((instance) => instance.id);

    // Duplicate check
    const whereDuplication: any = {
      instanceId: instanceId,
      model: data.model,
    };

    const checkDuplicate = await this.botRepository.findFirst({
      where: whereDuplication,
    });

    if (checkDuplicate) {
      throw new Error('Gemini Bot already exists');
    }

    const existingSettings = await this.settingsRepository.findFirst({
      where: {
        instanceId: instanceId,
      },
    });

    if (!existingSettings) {
      await this.settings(instance, {
        geminiCredsId: data.geminiCredsId,
        expire: data.expire || 300,
        keywordFinish: data.keywordFinish || 'bye',
        delayMessage: data.delayMessage || 1000,
        unknownMessage: data.unknownMessage || 'Sorry, I dont understand',
        listeningFromMe: data.listeningFromMe !== undefined ? data.listeningFromMe : true,
        stopBotFromMe: data.stopBotFromMe !== undefined ? data.stopBotFromMe : true,
        keepOpen: data.keepOpen !== undefined ? data.keepOpen : false,
        debounceTime: data.debounceTime || 1,
        ignoreJids: data.ignoreJids || [],
        speechToText: false,
      });
    } else if (!existingSettings.geminiCredsId && data.geminiCredsId) {
      await this.settingsRepository.update({
        where: {
          id: existingSettings.id,
        },
        data: {
          GeminiCreds: {
            connect: {
              id: data.geminiCredsId,
            },
          },
        },
      });
    }

    return super.createBot(instance, data);
  }

  protected async processBot(
    instance: any,
    remoteJid: string,
    bot: GeminiBot,
    session: IntegrationSession,
    settings: any,
    content: string,
    pushName?: string,
    msg?: any,
  ) {
    await this.geminiService.process(instance, remoteJid, bot, session, settings, content, pushName, msg);
  }

  // Credentials
  public async createGeminiCreds(instance: InstanceDto, data: GeminiCredsDto) {
    if (!this.integrationEnabled) throw new BadRequestException('Gemini is disabled');

    const instanceId = await this.prismaRepository.instance
      .findFirst({
        where: { name: instance.instanceName },
      })
      .then((instance) => instance.id);

    if (!data.apiKey) throw new BadRequestException('API Key is required');
    if (!data.name) throw new BadRequestException('Name is required');

    const existingApiKey = await this.credsRepository.findFirst({
      where: { apiKey: data.apiKey },
    });

    if (existingApiKey) {
      throw new BadRequestException('This API key is already registered.');
    }

    try {
      const creds = await this.credsRepository.create({
        data: {
          name: data.name,
          apiKey: data.apiKey,
          instanceId: instanceId,
        },
      });
      return creds;
    } catch (error) {
      this.logger.error(error);
      throw new Error('Error creating Gemini creds');
    }
  }

  public async findGeminiCreds(instance: InstanceDto) {
    if (!this.integrationEnabled) throw new BadRequestException('Gemini is disabled');

    const instanceId = await this.prismaRepository.instance
      .findFirst({ where: { name: instance.instanceName } })
      .then((instance) => instance.id);

    const creds = await this.credsRepository.findMany({
      where: { instanceId: instanceId },
      include: { GeminiBot: true },
    });
    return creds;
  }

  public async deleteCreds(instance: InstanceDto, credsId: string) {
    if (!this.integrationEnabled) throw new BadRequestException('Gemini is disabled');

    // ... verification logic ...
    await this.credsRepository.delete({ where: { id: credsId } });
    return { geminiCreds: { id: credsId } };
  }

  // Settings
  public async settings(instance: InstanceDto, data: any) {
    if (!this.integrationEnabled) throw new BadRequestException('Gemini is disabled');

    const instanceId = await this.prismaRepository.instance
      .findFirst({ where: { name: instance.instanceName } })
      .then((inst) => inst.id);

    const existingSettings = await this.settingsRepository.findFirst({
      where: { instanceId: instanceId },
    });

    const settingsData = {
      expire: data.expire,
      keywordFinish: data.keywordFinish,
      delayMessage: data.delayMessage,
      unknownMessage: data.unknownMessage,
      listeningFromMe: data.listeningFromMe,
      stopBotFromMe: data.stopBotFromMe,
      keepOpen: data.keepOpen,
      debounceTime: data.debounceTime,
      ignoreJids: data.ignoreJids,
      splitMessages: data.splitMessages,
      timePerChar: data.timePerChar,
      geminiIdFallback: data.fallbackId,
      GeminiCreds: data.geminiCredsId ? { connect: { id: data.geminiCredsId } } : undefined,
      speechToText: data.speechToText,
    };

    if (existingSettings) {
      const settings = await this.settingsRepository.update({
        where: { id: existingSettings.id },
        data: settingsData,
      });
      return { ...settings, fallbackId: settings.geminiIdFallback };
    } else {
      const settings = await this.settingsRepository.create({
        data: {
          ...settingsData,
          Instance: { connect: { id: instanceId } },
        },
      });
      return { ...settings, fallbackId: settings.geminiIdFallback };
    }
  }

  public async getModels() {
    return [
      { id: 'gemini-1.5-flash', object: 'model' },
      { id: 'gemini-1.5-pro', object: 'model' },
      { id: 'gemini-1.0-pro', object: 'model' },
      { id: 'gemini-2.0-flash-exp', object: 'model' },
    ];
  }
}
