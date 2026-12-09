import { describe, expect, test } from 'bun:test';
import { type ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { createCommandRegistry } from '../src/commands/registry';
import type { CommandInteractionContext } from '../src/commands/types';
import { createLogger } from '../src/config/logger';
import { InfrastructureError } from '../src/domain/errors';
import type { HealthCheckPort, LoggerPort } from '../src/domain/ports';
import { SystemStatusService } from '../src/services/system-status.service';

// Garante em tempo de compilação que ChatInputCommandInteraction do discord.js
// é compatível com CommandInteractionContext sem casts ou `any`.
function _assertDiscordInteractionCompatible(interaction: ChatInputCommandInteraction): CommandInteractionContext {
  return interaction;
}
void _assertDiscordInteractionCompatible;

function createMemoryLogger() {
  const lines: string[] = [];
  const logger = createLogger({
    env: 'production',
    level: 'debug',
    secrets: ['super-secret-discord-token', 'secret'],
    output: {
      log: (line) => lines.push(line),
      error: (line) => lines.push(line),
    },
  });

  return { logger, lines };
}

function createMockCommandInteraction(options: {
  commandName: string;
  subcommand?: string;
  inGuild?: boolean;
  roles?: readonly string[];
  guildId?: string;
  userId?: string;
}) {
  const replies: Array<{
    method: 'reply' | 'followUp' | 'editReply';
    content: string;
    flags?: number;
  }> = [];

  const interaction: CommandInteractionContext = {
    commandName: options.commandName,
    guildId: options.guildId ?? '123456789012345678',
    user: { id: options.userId ?? '999888777666555444' },
    replied: false,
    deferred: false,
    inGuild: () => options.inGuild ?? true,
    member: {
      roles: options.roles ?? [],
    },
    options: {
      getSubcommand: () => options.subcommand ?? 'ping',
    },
    reply: async (payload) => {
      replies.push({ method: 'reply', content: payload.content, flags: payload.flags });
    },
    followUp: async (payload) => {
      replies.push({ method: 'followUp', content: payload.content, flags: payload.flags });
    },
    editReply: async (payload) => {
      replies.push({ method: 'editReply', content: payload.content });
    },
  };

  return { interaction, replies };
}

describe('createCommandRegistry', () => {
  const adminRoleIds = ['111111111111111111'];
  const guildId = '123456789012345678';

  test('em development, inclui quiz e dev-ping no payload REST e roteia ambos', async () => {
    const { logger } = createMemoryLogger();
    const healthCheck: HealthCheckPort = {
      checkHealth: async () => ({ ok: true, latencyMs: 12 }),
    };
    const systemStatusService = new SystemStatusService({
      appEnv: 'development',
      guildId,
      healthCheck,
      logger,
    });

    const registry = createCommandRegistry({
      appEnv: 'development',
      adminRoleIds,
      systemStatusService,
      logger,
    });

    expect(registry.getCommandNames()).toEqual(['quiz', 'dev-ping']);
    expect(registry.hasCommand('quiz')).toBe(true);
    expect(registry.hasCommand('dev-ping')).toBe(true);

    const restNames = registry.getRestPayload().map((cmd) => cmd.name);
    expect(restNames).toEqual(['quiz', 'dev-ping']);

    const devPingInteraction = createMockCommandInteraction({
      commandName: 'dev-ping',
      roles: [],
    });
    await registry.handleInteraction(devPingInteraction.interaction);

    expect(devPingInteraction.replies).toHaveLength(1);
    expect(devPingInteraction.replies[0]?.flags).toBe(MessageFlags.Ephemeral);
    expect(devPingInteraction.replies[0]?.content).toContain('development');
    expect(devPingInteraction.replies[0]?.content).toContain('OK (12ms)');
  });

  test('em production, exclui dev-ping do payload REST e do roteamento em runtime', async () => {
    const { logger, lines } = createMemoryLogger();
    let healthCalls = 0;
    const healthCheck: HealthCheckPort = {
      checkHealth: async () => {
        healthCalls += 1;
        return { ok: true, latencyMs: 5 };
      },
    };
    const systemStatusService = new SystemStatusService({
      appEnv: 'production',
      guildId,
      healthCheck,
      logger,
    });

    const registry = createCommandRegistry({
      appEnv: 'production',
      adminRoleIds,
      systemStatusService,
      logger,
    });

    expect(registry.getCommandNames()).toEqual(['quiz']);
    expect(registry.hasCommand('quiz')).toBe(true);
    expect(registry.hasCommand('dev-ping')).toBe(false);
    expect(registry.getRestPayload().map((cmd) => cmd.name)).toEqual(['quiz']);

    const devPingAttempt = createMockCommandInteraction({
      commandName: 'dev-ping',
      roles: adminRoleIds,
    });
    await registry.handleInteraction(devPingAttempt.interaction);

    expect(healthCalls).toBe(0);
    expect(devPingAttempt.replies).toHaveLength(1);
    expect(devPingAttempt.replies[0]?.flags).toBe(MessageFlags.Ephemeral);
    expect(devPingAttempt.replies[0]?.content).toContain('não está disponível');
    expect(lines.some((line) => line.includes('"level":"warn"'))).toBe(true);
  });

  test('barra /quiz ping de membro sem cargo em ADMIN_ROLE_IDS antes de chamar SystemStatusService', async () => {
    const { logger } = createMemoryLogger();
    let statusCalls = 0;
    const systemStatusService = {
      getStatus: async () => {
        statusCalls += 1;
        return {
          appEnv: 'production' as const,
          guildId,
          databaseOk: true,
          latencyMs: 3,
          uptimeSeconds: 10,
        };
      },
    };

    const registry = createCommandRegistry({
      appEnv: 'production',
      adminRoleIds,
      systemStatusService,
      logger,
    });

    const unauthorizedAttempt = createMockCommandInteraction({
      commandName: 'quiz',
      subcommand: 'ping',
      roles: ['999999999999999999'],
    });
    Object.assign(unauthorizedAttempt.interaction, {
      memberPermissions: { has: () => true },
    });

    await registry.handleInteraction(unauthorizedAttempt.interaction);

    expect(statusCalls).toBe(0);
    expect(unauthorizedAttempt.replies).toHaveLength(1);
    expect(unauthorizedAttempt.replies[0]?.flags).toBe(MessageFlags.Ephemeral);
    expect(unauthorizedAttempt.replies[0]?.content).toContain('cargos administrativos');
  });

  test('executa /quiz ping para membro com cargo em ADMIN_ROLE_IDS e responde ephemeral sem vazar segredos', async () => {
    const { logger } = createMemoryLogger();
    let statusCalls = 0;
    const healthCheck: HealthCheckPort = {
      checkHealth: async () => ({ ok: true, latencyMs: 18 }),
    };
    const rawService = new SystemStatusService({
      appEnv: 'production',
      guildId,
      healthCheck,
      logger,
    });
    const spiedService = {
      getStatus: async () => {
        statusCalls += 1;
        return rawService.getStatus();
      },
    };

    const registry = createCommandRegistry({
      appEnv: 'production',
      adminRoleIds,
      systemStatusService: spiedService,
      logger,
    });

    const authorizedAttempt = createMockCommandInteraction({
      commandName: 'quiz',
      subcommand: 'ping',
      roles: ['111111111111111111'],
    });

    await registry.handleInteraction(authorizedAttempt.interaction);

    expect(statusCalls).toBe(1);
    expect(authorizedAttempt.replies).toHaveLength(1);
    expect(authorizedAttempt.replies[0]?.flags).toBe(MessageFlags.Ephemeral);
    const content = authorizedAttempt.replies[0]?.content ?? '';
    expect(content).toContain('production');
    expect(content).toContain('OK (18ms)');
    expect(content).not.toContain('postgres');
    expect(content).not.toContain('TOKEN');
  });

  test('trata InfrastructureError em HealthCheckPort com fallback databaseOk=false sem vazar DATABASE_URL no Discord nem nos logs', async () => {
    const { logger, lines } = createMemoryLogger();
    const failingHealthCheck: HealthCheckPort = {
      checkHealth: async () => {
        throw new InfrastructureError(
          'Falha ao conectar em postgresql://user:secret@localhost:5432/db',
        );
      },
    };

    const systemStatusService = new SystemStatusService({
      appEnv: 'production',
      guildId,
      healthCheck: failingHealthCheck,
      logger: logger as LoggerPort,
    });

    const status = await systemStatusService.getStatus();
    expect(status.databaseOk).toBe(false);
    expect(status.latencyMs).toBe(-1);

    const registry = createCommandRegistry({
      appEnv: 'production',
      adminRoleIds,
      systemStatusService,
      logger,
    });

    const pingAttempt = createMockCommandInteraction({
      commandName: 'quiz',
      subcommand: 'ping',
      roles: ['111111111111111111'],
    });

    await registry.handleInteraction(pingAttempt.interaction);

    expect(pingAttempt.replies).toHaveLength(1);
    expect(pingAttempt.replies[0]?.flags).toBe(MessageFlags.Ephemeral);
    const replyContent = pingAttempt.replies[0]?.content ?? '';
    expect(replyContent).toContain('INDISPONÍVEL');
    expect(replyContent).not.toContain('postgresql://');
    expect(replyContent).not.toContain('secret');

    const errorLines = lines.filter((line) => line.includes('"level":"error"'));
    expect(errorLines.length).toBeGreaterThanOrEqual(1);
    const combinedLogs = errorLines.join('\n');
    expect(combinedLogs).not.toContain('user:secret');
    expect(combinedLogs).toContain('postgresql://[REDACTED]@localhost:5432/db');
  });
});
