import {
  type ChatInputCommandInteraction,
  Client,
  Events,
  GatewayIntentBits,
  type Interaction,
  REST,
} from 'discord.js';
import { createCommandRegistry, type CommandRegistry } from './commands/registry';
import type { CommandInteractionContext } from './commands/types';
import { loadEnv, type AppEnvConfig } from './config/env';
import { createLogger, sanitizeError, type Logger } from './config/logger';
import {
  connectDatabase,
  createPrismaClient,
  disconnectDatabase,
  type PrismaLifecycleClient,
} from './db/prisma';
import {
  HealthRepository,
  type DatabasePingClient,
} from './repositories/health.repository';
import {
  deployGuildCommands,
  type RestCommandPublisher,
} from './scripts/deploy-commands';
import { SystemStatusService } from './services/system-status.service';

export type BootstrapPrismaClient = PrismaLifecycleClient & DatabasePingClient;

export interface ReadyClientLike {
  readonly user: { readonly tag: string } | null;
}

export interface ChatInputInteractionLike extends CommandInteractionContext {
  isChatInputCommand(): boolean;
}

function isChatInputCommandContext(
  interaction: Interaction | ChatInputInteractionLike,
): interaction is ChatInputCommandInteraction | ChatInputInteractionLike {
  return interaction.isChatInputCommand();
}

export interface DiscordClientLike {
  once(
    event: Events.ClientReady,
    listener: (readyClient: ReadyClientLike) => void,
  ): unknown;
  on(
    event: Events.InteractionCreate,
    listener: (interaction: Interaction | ChatInputInteractionLike) => void,
  ): unknown;
  on(event: Events.Error, listener: (error: Error) => void): unknown;
  login(token: string): Promise<string>;
  destroy(): void | Promise<void>;
}

export interface BootstrapDependencies {
  readonly env?: AppEnvConfig;
  readonly logger?: Logger;
  readonly prisma?: BootstrapPrismaClient;
  readonly discordClient?: DiscordClientLike;
  readonly restClient?: RestCommandPublisher;
}

export interface BootstrappedApp {
  readonly env: AppEnvConfig;
  readonly logger: Logger;
  readonly registry: CommandRegistry;
  start(): Promise<void>;
  shutdown(): Promise<void>;
}

/**
 * Composition root explícito da aplicação: conecta configuração, logger,
 * persistência, serviços, registro condicional de comandos e cliente Discord.
 */
export function bootstrapApp(deps?: BootstrapDependencies): BootstrappedApp {
  const env = deps?.env ?? loadEnv();
  const secrets = [env.DISCORD_TOKEN, env.DATABASE_URL];

  const logger =
    deps?.logger ??
    createLogger({
      env: env.APP_ENV,
      level: env.LOG_LEVEL,
      secrets,
    });

  const prisma: BootstrapPrismaClient =
    deps?.prisma ?? createPrismaClient(env.DATABASE_URL);
  const healthRepository = new HealthRepository(prisma);
  const systemStatusService = new SystemStatusService({
    appEnv: env.APP_ENV,
    guildId: env.GUILD_ID,
    healthCheck: healthRepository,
    logger,
  });
  const registry = createCommandRegistry({
    appEnv: env.APP_ENV,
    adminRoleIds: env.ADMIN_ROLE_IDS,
    systemStatusService,
    logger,
  });

  const discordClient: DiscordClientLike =
    deps?.discordClient ??
    new Client({
      intents: [GatewayIntentBits.Guilds],
    });

  discordClient.once(Events.ClientReady, (readyClient) => {
    logger.info('Bot conectado ao Discord Gateway', {
      appEnv: env.APP_ENV,
      guildId: env.GUILD_ID,
      botTag: readyClient.user?.tag ?? 'unknown',
    });
  });

  discordClient.on(Events.InteractionCreate, (interaction) => {
    if (!isChatInputCommandContext(interaction)) {
      return;
    }

    void registry.handleInteraction(interaction).catch((error: unknown) => {
      logger.error('Erro não tratado ao processar interação', {
        commandName: interaction.commandName,
        error: sanitizeError(error, secrets),
      });
    });
  });

  discordClient.on(Events.Error, (error) => {
    logger.error('Erro no Discord Client', {
      error: sanitizeError(error, secrets),
    });
  });

  let shutdownPromise: Promise<void> | null = null;

  async function start(): Promise<void> {
    logger.info('Inicializando bot Discord', {
      appEnv: env.APP_ENV,
      guildId: env.GUILD_ID,
      commands: registry.getCommandNames(),
    });

    await connectDatabase(prisma);
    await discordClient.login(env.DISCORD_TOKEN);

    if (env.APP_ENV === 'development') {
      const rest =
        deps?.restClient ??
        new REST({ version: '10' }).setToken(env.DISCORD_TOKEN);

      await deployGuildCommands({
        rest,
        clientId: env.DISCORD_CLIENT_ID,
        guildId: env.GUILD_ID,
        commands: registry.getRestPayload(),
        logger,
      });
      return;
    }

    logger.info(
      'Sincronização automática de slash commands desativada em produção (use `bun run commands:deploy`)',
      {
        appEnv: env.APP_ENV,
        guildId: env.GUILD_ID,
        commands: registry.getCommandNames(),
      },
    );
  }

  async function shutdown(): Promise<void> {
    if (shutdownPromise) {
      return shutdownPromise;
    }

    shutdownPromise = (async () => {
      try {
        await discordClient.destroy();
      } catch (error) {
        logger.error('Falha ao encerrar Discord Client durante shutdown', {
          error: sanitizeError(error, secrets),
        });
      }

      try {
        await disconnectDatabase(prisma);
      } catch (error) {
        logger.error('Falha ao desconectar Prisma durante shutdown', {
          error: sanitizeError(error, secrets),
        });
      }
    })();

    return shutdownPromise;
  }

  return {
    env,
    logger,
    registry,
    start,
    shutdown,
  };
}
