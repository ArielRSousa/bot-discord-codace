import { describe, expect, test } from 'bun:test';
import { createLogger, redactSensitiveData, sanitizeError } from '../src/config/logger';
import {
  AppError,
  InfrastructureError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../src/domain/errors';

describe('createLogger', () => {
  test('emite formato legível em development e JSON estruturado em linha única em production', () => {
    const devLogs: string[] = [];
    const devLogger = createLogger({
      env: 'development',
      level: 'debug',
      output: {
        log: (line) => devLogs.push(line),
        error: (line) => devLogs.push(line),
      },
    });

    devLogger.info('Bot inicializado', { guildId: '123456789012345678' });
    expect(devLogs).toHaveLength(1);
    const devLine = devLogs[0] ?? '';
    expect(devLine).toContain('INFO');
    expect(devLine).toContain('Bot inicializado');
    expect(devLine).toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);

    const prodLogs: string[] = [];
    const prodLogger = createLogger({
      env: 'production',
      level: 'info',
      output: {
        log: (line) => prodLogs.push(line),
        error: (line) => prodLogs.push(line),
      },
    });

    prodLogger.debug('Mensagem ignorada pelo nível info');
    expect(prodLogs).toHaveLength(0);

    prodLogger.info('Bot conectado', { guildId: '987654321098765432' });
    expect(prodLogs).toHaveLength(1);
    const prodLine = prodLogs[0] ?? '';
    expect(prodLine).not.toContain('\n');

    const parsed = JSON.parse(prodLine) as Record<string, unknown>;
    expect(parsed.level).toBe('info');
    expect(parsed.message).toBe('Bot conectado');
    expect(parsed.guildId).toBe('987654321098765432');
    expect(typeof parsed.timestamp).toBe('string');
  });

  test('redige automaticamente campos sensíveis nos metadados e protege referências circulares', () => {
    const circular: Record<string, unknown> = {
      DISCORD_TOKEN: 'raw-token-1',
      token: 'raw-token-2',
      discordToken: 'raw-token-3',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      databaseUrl: 'postgres://user:pass@localhost:5432/db',
      password: 'my-password',
      secret: 'my-secret',
      authorization: 'Bearer abc.def.ghi',
      cookie: 'session=xyz',
      apiKey: 'key-12345',
      nested: {
        safeField: 'visible-value',
        ApiKey: 'nested-key',
      },
    };
    circular.self = circular;

    const redacted = redactSensitiveData(circular) as Record<string, unknown>;

    expect(redacted.DISCORD_TOKEN).toBe('[REDACTED]');
    expect(redacted.token).toBe('[REDACTED]');
    expect(redacted.discordToken).toBe('[REDACTED]');
    expect(redacted.DATABASE_URL).toBe('[REDACTED]');
    expect(redacted.databaseUrl).toBe('[REDACTED]');
    expect(redacted.password).toBe('[REDACTED]');
    expect(redacted.secret).toBe('[REDACTED]');
    expect(redacted.authorization).toBe('[REDACTED]');
    expect(redacted.cookie).toBe('[REDACTED]');
    expect(redacted.apiKey).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).safeField).toBe('visible-value');
    expect((redacted.nested as Record<string, unknown>).ApiKey).toBe('[REDACTED]');
    expect(redacted.self).toBe('[Circular]');
  });

  test('mascara credenciais em URLs postgres, headers Bot/Bearer e segredos registrados em strings e Errors', () => {
    const secrets = ['super-secret-discord-token-999'];
    const rawText =
      'Falha ao conectar em postgresql://admin:senhaSuperSecreta@db.host:5432/prod com header Bot token.abc.123 e Bearer bearer.xyz.456 usando super-secret-discord-token-999';

    const redactedString = redactSensitiveData(rawText, secrets) as string;
    expect(redactedString).not.toContain('senhaSuperSecreta');
    expect(redactedString).not.toContain('token.abc.123');
    expect(redactedString).not.toContain('bearer.xyz.456');
    expect(redactedString).not.toContain('super-secret-discord-token-999');
    expect(redactedString).toContain('[REDACTED]');

    const errorWithSecret = new Error(
      'Erro postgres://user:secretpass@127.0.0.1:5432/app token=super-secret-discord-token-999',
    );
    const sanitized = sanitizeError(errorWithSecret, secrets);
    expect(sanitized.message).not.toContain('secretpass');
    expect(sanitized.message).not.toContain('super-secret-discord-token-999');
    expect(sanitized.message).toContain('[REDACTED]');
  });

  test('sanitizeError preserva name, code e isOperational de AppError sem vazar segredos', () => {
    const secrets = ['top-secret-value'];
    const errors: AppError[] = [
      new UnauthorizedError('Sem permissão com token top-secret-value'),
      new ValidationError('Campo inválido'),
      new NotFoundError('Pergunta 42 não encontrada'),
      new InfrastructureError('Falha ao conectar em postgresql://u:p@host:5432/db'),
    ];

    const sanitizedList = errors.map((err) => sanitizeError(err, secrets));

    expect(sanitizedList[0]).toMatchObject({
      name: 'UnauthorizedError',
      code: 'UNAUTHORIZED',
      isOperational: true,
    });
    expect(sanitizedList[0]?.message).not.toContain('top-secret-value');
    expect(sanitizedList[0]?.message).toContain('[REDACTED]');

    expect(sanitizedList[1]).toMatchObject({
      name: 'ValidationError',
      code: 'VALIDATION_ERROR',
      isOperational: true,
      message: 'Campo inválido',
    });

    expect(sanitizedList[2]).toMatchObject({
      name: 'NotFoundError',
      code: 'NOT_FOUND',
      isOperational: true,
      message: 'Pergunta 42 não encontrada',
    });

    expect(sanitizedList[3]).toMatchObject({
      name: 'InfrastructureError',
      code: 'INFRASTRUCTURE_ERROR',
      isOperational: false,
    });
    expect(sanitizedList[3]?.message).not.toContain('u:p@');
    expect(sanitizedList[3]?.message).toContain('[REDACTED]');
  });
});
