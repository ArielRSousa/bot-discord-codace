import { describe, expect, test } from 'bun:test';
import { Events, MessageFlags, Routes } from 'discord.js';
import {
  bootstrapApp,
  type BootstrapPrismaClient,
  type ChatInputInteractionLike,
  type DiscordClientLike,
  type ReadyClientLike,
} from '../src/bootstrap';
import type { SlashCommandJsonBody } from '../src/commands/types';
import type { AppEnvConfig } from '../src/config/env';
import { createLogger } from '../src/config/logger';
import { deployGuildCommands, type RestCommandPublisher } from '../src/scripts/deploy-commands';

const TEST_DISCORD_TOKEN = 'test-discord-token-value-for-redaction';
const TEST_DATABASE_URL = 'postgresql://codace_user:codace_secret@localhost:5432/codace_test';

function createTestEnv(appEnv: 'development' | 'production'): AppEnvConfig {
  return Object.freeze({
    APP_ENV: appEnv,
    NODE_ENV: appEnv,
    DISCORD_TOKEN: TEST_DISCORD_TOKEN,
    DISCORD_CLIENT_ID: '123456789012345678',
    GUILD_ID: '234567890123456789',
    DATABASE_URL: TEST_DATABASE_URL,
    ADMIN_ROLE_IDS: ['345678901234567890'],
    QUIZ_CHANNEL_ID: undefined,
    OPS_CHANNEL_ID: undefined,
    LOG_LEVEL: appEnv === 'production' ? 'info' : 'debug',
  });
}

function createMemoryLogger(env: 'development' | 'production') {
  const lines: string[] = [];
  const logger = createLogger({
    env,
    level: 'debug',
    secrets: [TEST_DISCORD_TOKEN, TEST_DATABASE_URL],
    output: {
      log: (line) => lines.push(line),
      error: (line) => lines.push(line),
    },
  });

  return { logger, lines };
}

function createMockPrisma(options?: {
  failConnect?: boolean;
  failDisconnect?: boolean;
}) {
  const events: string[] = [];

  const prisma: BootstrapPrismaClient = {
    $connect: async () => {
      events.push('prisma:connect');
      if (options?.failConnect) {
        throw new Error(`Falha ao conectar em ${TEST_DATABASE_URL}`);
      }
    },
    $disconnect: async () => {
      events.push('prisma:disconnect');
      if (options?.failDisconnect) {
        throw new Error(`Falha ao desconectar de ${TEST_DATABASE_URL}`);
      }
    },
    $queryRaw: async () => [{ '?column?': 1 }],
  };

  return { prisma, events };
}

function createMockDiscordClient(options?: { failLogin?: boolean }) {
  const events: string[] = [];
  const loginTokens: string[] = [];
  let readyListener: ((readyClient: ReadyClientLike) => void) | undefined;
  let interactionListener: ((interaction: ChatInputInteractionLike) => void) | undefined;
  let errorListener: ((error: Error) => void) | undefined;

  const client: DiscordClientLike = {
    once: (_event, listener) => {
      readyListener = listener;
      return client;
    },
    on: ((
      event: Events.InteractionCreate | Events.Error,
      listener: ((interaction: ChatInputInteractionLike) => void) | ((error: Error) => void),
    ) => {
      if (event === Events.InteractionCreate) {
        interactionListener = listener as (interaction: ChatInputInteractionLike) => void;
      } else if (event === Events.Error) {
        errorListener = listener as (error: Error) => void;
      }
      return client;
    }) as DiscordClientLike['on'],
    login: async (token: string) => {
      events.push('discord:login');
      loginTokens.push(token);
      if (options?.failLogin) {
        throw new Error(`Login falhou com token ${TEST_DISCORD_TOKEN}`);
      }
      readyListener?.({ user: { tag: 'codace-bot#0001' } });
      return 'logged-in';
    },
    destroy: async () => {
      events.push('discord:destroy');
    },
  };

  return {
    client,
    events,
    loginTokens,
    emitInteraction: (interaction: ChatInputInteractionLike) => interactionListener?.(interaction),
    emitError: (error: Error) => errorListener?.(error),
  };
}

function createMockRestClient() {
  const calls: Array<{ route: `/${string}`; body: unknown }> = [];

  const restClient: RestCommandPublisher = {
    put: async (route, options) => {
      calls.push({ route, body: options.body });
      return [];
    },
  };

  return { restClient, calls };
}

describe('bootstrapApp e deployGuildCommands', () => {
  test('em development, conecta banco, faz login no Discord e sincroniza quiz + dev-ping na GUILD_ID', async () => {
    const env = createTestEnv('development');
    const { logger, lines } = createMemoryLogger('development');
    const { prisma, events: prismaEvents } = createMockPrisma();
    const { client, events: discordEvents, loginTokens, emitInteraction } =
      createMockDiscordClient();
    const { restClient, calls: restCalls } = createMockRestClient();

    const app = bootstrapApp({
      env,
      logger,
      prisma,
      discordClient: client,
      restClient,
    });

    await app.start();

    expect(prismaEvents).toEqual(['prisma:connect']);
    expect(discordEvents).toEqual(['discord:login']);
    expect(loginTokens).toEqual([TEST_DISCORD_TOKEN]);
    expect(app.registry.getCommandNames()).toEqual(['quiz', 'dev-ping']);

    expect(restCalls).toHaveLength(1);
    expect(restCalls[0]?.route).toBe(
      Routes.applicationGuildCommands(env.DISCORD_CLIENT_ID, env.GUILD_ID),
    );
    const syncedNames = (restCalls[0]?.body as SlashCommandJsonBody[]).map((cmd) => cmd.name);
    expect(syncedNames).toEqual(['quiz', 'dev-ping']);

    const replies: Array<{ content: string; flags: MessageFlags.Ephemeral }> = [];
    const devPingInteraction: ChatInputInteractionLike = {
      commandName: 'dev-ping',
      guildId: env.GUILD_ID,
      user: { id: '555444333222111000' },
      replied: false,
      deferred: false,
      inGuild: () => true,
      member: { roles: [] },
      options: { getSubcommand: () => 'ping' },
      isChatInputCommand: () => true,
      reply: async (payload) => {
        replies.push(payload);
      },
      followUp: async (payload) => {
        replies.push(payload);
      },
      editReply: async () => {},
    };

    emitInteraction(devPingInteraction);
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(replies).toHaveLength(1);
    expect(replies[0]?.flags).toBe(MessageFlags.Ephemeral);
    expect(replies[0]?.content).toContain('development');

    const nonChatInteraction: ChatInputInteractionLike = {
      ...devPingInteraction,
      isChatInputCommand: () => false,
    };
    emitInteraction(nonChatInteraction);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(replies).toHaveLength(1);

    const logsCombined = lines.join('\n');
    expect(logsCombined).not.toContain(TEST_DISCORD_TOKEN);
    expect(logsCombined).not.toContain('codace_secret');

    await app.shutdown();
    expect(discordEvents).toEqual(['discord:login', 'discord:destroy']);
    expect(prismaEvents).toEqual(['prisma:connect', 'prisma:disconnect']);
  });

  test('em production, conecta banco e faz login sem sync automático, expondo apenas quiz', async () => {
    const env = createTestEnv('production');
    const { logger, lines } = createMemoryLogger('production');
    const { prisma, events: prismaEvents } = createMockPrisma();
    const { client, events: discordEvents, emitError } = createMockDiscordClient();
    const { restClient, calls: restCalls } = createMockRestClient();

    const app = bootstrapApp({
      env,
      logger,
      prisma,
      discordClient: client,
      restClient,
    });

    await app.start();

    expect(prismaEvents).toEqual(['prisma:connect']);
    expect(discordEvents).toEqual(['discord:login']);
    expect(restCalls).toHaveLength(0);
    expect(app.registry.getCommandNames()).toEqual(['quiz']);
    expect(app.registry.hasCommand('dev-ping')).toBe(false);

    emitError(new Error(`Falha no gateway com ${TEST_DISCORD_TOKEN}`));

    const logsCombined = lines.join('\n');
    expect(logsCombined).toContain('Sincronização automática de slash commands desativada em produção');
    expect(logsCombined).not.toContain(TEST_DISCORD_TOKEN);
    expect(logsCombined).toContain('[REDACTED]');

    await app.shutdown();
  });

  test('deployGuildCommands envia Routes.applicationGuildCommands com payload filtrado e sem vazar DISCORD_TOKEN', async () => {
    const env = createTestEnv('production');
    const { logger, lines } = createMemoryLogger('production');
    const { prisma } = createMockPrisma();
    const { restClient, calls: restCalls } = createMockRestClient();

    const app = bootstrapApp({
      env,
      logger,
      prisma,
      restClient,
    });

    const payload = app.registry.getRestPayload();
    expect(payload.map((cmd) => cmd.name)).toEqual(['quiz']);

    await deployGuildCommands({
      rest: restClient,
      clientId: env.DISCORD_CLIENT_ID,
      guildId: env.GUILD_ID,
      commands: payload,
      logger,
    });

    expect(restCalls).toHaveLength(1);
    expect(restCalls[0]?.route).toBe(
      Routes.applicationGuildCommands(env.DISCORD_CLIENT_ID, env.GUILD_ID),
    );
    expect(restCalls[0]?.body).toEqual(payload);

    const logsCombined = lines.join('\n');
    expect(logsCombined).toContain(env.GUILD_ID);
    expect(logsCombined).toContain('quiz');
    expect(logsCombined).not.toContain(TEST_DISCORD_TOKEN);
    expect(logsCombined).not.toContain('codace_secret');
  });

  test('shutdown() destrói Discord Client e desconecta PrismaClient mesmo após inicialização parcial', async () => {
    const env = createTestEnv('development');
    const { logger, lines } = createMemoryLogger('development');
    const { prisma, events: prismaEvents } = createMockPrisma();
    const { client, events: discordEvents } = createMockDiscordClient({ failLogin: true });
    const { restClient } = createMockRestClient();

    const app = bootstrapApp({
      env,
      logger,
      prisma,
      discordClient: client,
      restClient,
    });

    await expect(app.start()).rejects.toThrow('Login falhou');

    await app.shutdown();
    // Chamada repetida deve ser idempotente sem duplicar desconexões
    await app.shutdown();

    expect(prismaEvents).toEqual(['prisma:connect', 'prisma:disconnect']);
    expect(discordEvents).toEqual(['discord:login', 'discord:destroy']);

    const logsCombined = lines.join('\n');
    expect(logsCombined).not.toContain(TEST_DISCORD_TOKEN);
    expect(logsCombined).not.toContain('codace_secret');
  });

  test('instancia Client real do discord.js por padrão e encerra sem erros em shutdown()', async () => {
    const env = createTestEnv('production');
    const { logger } = createMemoryLogger('production');
    const { prisma, events: prismaEvents } = createMockPrisma();

    const app = bootstrapApp({
      env,
      logger,
      prisma,
    });

    expect(app.registry.getCommandNames()).toEqual(['quiz']);
    await app.shutdown();
    expect(prismaEvents).toEqual(['prisma:disconnect']);
  });
});
