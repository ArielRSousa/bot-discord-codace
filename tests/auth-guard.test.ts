import { describe, expect, test } from 'bun:test';
import { MessageFlags } from 'discord.js';
import { assertAdminAuthorized, extractMemberRoleIds } from '../src/commands/auth.guard';
import { respondWithInteractionError } from '../src/commands/error-responder';
import type { AdminAuthContext } from '../src/commands/types';
import {
  InfrastructureError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../src/domain/errors';
import type { LoggerPort } from '../src/domain/ports';

function createSpyLogger() {
  const entries: Array<{
    level: 'debug' | 'info' | 'warn' | 'error';
    message: string;
    meta?: Record<string, unknown>;
  }> = [];

  const logger: LoggerPort = {
    debug: (message, meta) => entries.push({ level: 'debug', message, meta }),
    info: (message, meta) => entries.push({ level: 'info', message, meta }),
    warn: (message, meta) => entries.push({ level: 'warn', message, meta }),
    error: (message, meta) => entries.push({ level: 'error', message, meta }),
  };

  return { logger, entries };
}

function createMockReplyInteraction(overrides?: { replied?: boolean; deferred?: boolean }) {
  const calls: Array<{
    method: 'reply' | 'followUp' | 'editReply';
    options: { content: string; flags?: number };
  }> = [];

  const interaction = {
    replied: overrides?.replied ?? false,
    deferred: overrides?.deferred ?? false,
    commandName: 'quiz',
    guildId: '123456789012345678',
    user: { id: '999888777666555444' },
    reply: async (options: { content: string; flags: MessageFlags.Ephemeral }) => {
      calls.push({ method: 'reply', options });
    },
    followUp: async (options: { content: string; flags: MessageFlags.Ephemeral }) => {
      calls.push({ method: 'followUp', options });
    },
    editReply: async (options: { content: string }) => {
      calls.push({ method: 'editReply', options });
    },
  };

  return { interaction, calls };
}

describe('assertAdminAuthorized', () => {
  const adminRoleIds = ['111111111111111111', '222222222222222222'];

  test('autoriza membro em guild que possua pelo menos um cargo presente em ADMIN_ROLE_IDS', () => {
    const arrayMemberContext: AdminAuthContext = {
      inGuild: () => true,
      member: {
        roles: ['999999999999999999', '222222222222222222'],
      },
    };

    expect(() => assertAdminAuthorized(arrayMemberContext, adminRoleIds)).not.toThrow();

    const cacheMemberContext: AdminAuthContext = {
      inGuild: () => true,
      member: {
        roles: {
          cache: new Map<string, unknown>([
            ['111111111111111111', { id: '111111111111111111' }],
            ['333333333333333333', { id: '333333333333333333' }],
          ]),
        },
      },
    };

    expect(() => assertAdminAuthorized(cacheMemberContext, adminRoleIds)).not.toThrow();
    expect(extractMemberRoleIds(cacheMemberContext.member)).toEqual([
      '111111111111111111',
      '333333333333333333',
    ]);
  });

  test('recusa membro com permissão nativa Administrator quando não possui cargo em ADMIN_ROLE_IDS', () => {
    const contextWithNativeAdminOnly = {
      inGuild: () => true,
      memberPermissions: {
        has: () => true,
      },
      member: {
        permissions: '8',
        roles: ['333333333333333333'],
      },
    } satisfies AdminAuthContext & {
      memberPermissions: { has: () => boolean };
      member: { permissions: string; roles: string[] };
    };

    expect(() => assertAdminAuthorized(contextWithNativeAdminOnly, adminRoleIds)).toThrow(
      UnauthorizedError,
    );
  });

  test('recusa interação fora de guild ou membro sem cargos', () => {
    const dmContext: AdminAuthContext = {
      inGuild: () => false,
      member: {
        roles: ['111111111111111111'],
      },
    };

    expect(() => assertAdminAuthorized(dmContext, adminRoleIds)).toThrow(UnauthorizedError);

    const emptyRolesContext: AdminAuthContext = {
      inGuild: () => true,
      member: {
        roles: [],
      },
    };

    expect(() => assertAdminAuthorized(emptyRolesContext, adminRoleIds)).toThrow(
      UnauthorizedError,
    );

    const nullMemberContext: AdminAuthContext = {
      inGuild: () => true,
      member: null,
    };

    expect(() => assertAdminAuthorized(nullMemberContext, adminRoleIds)).toThrow(
      UnauthorizedError,
    );
  });
});

describe('respondWithInteractionError', () => {
  test('responde em modo ephemeral para UnauthorizedError, ValidationError, NotFoundError e Error genérico sem vazar segredos', async () => {
    const { logger, entries } = createSpyLogger();

    const unauthMock = createMockReplyInteraction();
    await respondWithInteractionError(
      unauthMock.interaction,
      new UnauthorizedError('Sem cargo'),
      logger,
    );
    expect(unauthMock.calls).toHaveLength(1);
    expect(unauthMock.calls[0]?.method).toBe('reply');
    expect(unauthMock.calls[0]?.options.flags).toBe(MessageFlags.Ephemeral);
    expect(unauthMock.calls[0]?.options.content).toContain('cargos administrativos');

    const validationMock = createMockReplyInteraction({ replied: true });
    await respondWithInteractionError(
      validationMock.interaction,
      new ValidationError('Subcomando inválido.'),
      logger,
    );
    expect(validationMock.calls).toHaveLength(1);
    expect(validationMock.calls[0]?.method).toBe('followUp');
    expect(validationMock.calls[0]?.options.flags).toBe(MessageFlags.Ephemeral);
    expect(validationMock.calls[0]?.options.content).toContain('Subcomando inválido.');

    const notFoundMock = createMockReplyInteraction({ deferred: true });
    await respondWithInteractionError(
      notFoundMock.interaction,
      new NotFoundError('Pergunta 10 não encontrada.'),
      logger,
    );
    expect(notFoundMock.calls).toHaveLength(1);
    expect(notFoundMock.calls[0]?.method).toBe('editReply');
    expect(notFoundMock.calls[0]?.options.flags).toBeUndefined();
    expect(notFoundMock.calls[0]?.options.content).toContain('Pergunta 10 não encontrada.');

    const secretMock = createMockReplyInteraction();
    const leakError = new InfrastructureError(
      'Falha ao conectar em postgresql://admin:supersecret@db.internal:5432/codace com Bot MTAxSecretToken.abc.xyz',
    );
    await respondWithInteractionError(secretMock.interaction, leakError, logger);

    expect(secretMock.calls).toHaveLength(1);
    expect(secretMock.calls[0]?.method).toBe('reply');
    expect(secretMock.calls[0]?.options.flags).toBe(MessageFlags.Ephemeral);
    const discordContent = secretMock.calls[0]?.options.content ?? '';
    expect(discordContent).not.toContain('supersecret');
    expect(discordContent).not.toContain('postgresql://');
    expect(discordContent).not.toContain('MTAxSecretToken');
    expect(discordContent).not.toContain('at ');

    const errorLogs = entries.filter((entry) => entry.level === 'error');
    expect(errorLogs.length).toBeGreaterThanOrEqual(1);
    const serializedLog = JSON.stringify(errorLogs[0]);
    expect(serializedLog).not.toContain('supersecret');
    expect(serializedLog).not.toContain('MTAxSecretToken');
    expect(serializedLog).toContain('[REDACTED]');
  });
});
