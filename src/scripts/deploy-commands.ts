import { REST, Routes } from 'discord.js';
import { createCommandRegistry } from '../commands/registry';
import type { SlashCommandJsonBody } from '../commands/types';
import { loadEnv } from '../config/env';
import { createLogger, sanitizeError } from '../config/logger';
import { createPrismaClient, disconnectDatabase } from '../db/prisma';
import type { LoggerPort } from '../domain/ports';
import { HealthRepository } from '../repositories/health.repository';
import { SystemStatusService } from '../services/system-status.service';

export interface RestCommandPublisher {
  put(route: `/${string}`, options: { body: unknown }): Promise<unknown>;
}

export interface DeployGuildCommandsParams {
  readonly rest: RestCommandPublisher;
  readonly clientId: string;
  readonly guildId: string;
  readonly commands: readonly SlashCommandJsonBody[];
  readonly logger: LoggerPort;
}

/**
 * Publica a lista de slash commands já filtrada por ambiente na guild configurada.
 */
export async function deployGuildCommands(params: DeployGuildCommandsParams): Promise<void> {
  const { rest, clientId, guildId, commands, logger } = params;
  const route = Routes.applicationGuildCommands(clientId, guildId);

  await rest.put(route, { body: commands });

  logger.info('Slash commands sincronizados na guild', {
    guildId,
    commandCount: commands.length,
    commands: commands.map((command) => command.name),
  });
}

export async function runDeployCommandsCli(): Promise<void> {
  const env = loadEnv();
  const secrets = [env.DISCORD_TOKEN, env.DATABASE_URL];
  const logger = createLogger({
    env: env.APP_ENV,
    level: env.LOG_LEVEL,
    secrets,
  });
  const prisma = createPrismaClient(env.DATABASE_URL);

  try {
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
    const commands = registry.getRestPayload();
    const rest = new REST({ version: '10' }).setToken(env.DISCORD_TOKEN);

    logger.info('Iniciando deploy de slash commands', {
      appEnv: env.APP_ENV,
      guildId: env.GUILD_ID,
      commandCount: commands.length,
    });

    await deployGuildCommands({
      rest,
      clientId: env.DISCORD_CLIENT_ID,
      guildId: env.GUILD_ID,
      commands,
      logger,
    });
  } finally {
    try {
      await disconnectDatabase(prisma);
    } catch (disconnectError) {
      logger.warn('Falha ao desconectar Prisma após deploy de comandos', {
        error: sanitizeError(disconnectError, secrets),
      });
    }
  }
}

if (import.meta.main) {
  runDeployCommandsCli()
    .then(() => {
      process.exit(0);
    })
    .catch((error: unknown) => {
      const secrets = [process.env.DISCORD_TOKEN ?? '', process.env.DATABASE_URL ?? ''].filter(
        (value) => value.length > 0,
      );
      const fallbackLogger = createLogger({
        env: process.env.APP_ENV === 'production' ? 'production' : 'development',
        secrets,
      });

      fallbackLogger.error('Falha ao executar deploy de slash commands', {
        error: sanitizeError(error, secrets),
      });
      process.exit(1);
    });
}
