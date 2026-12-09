import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { EnvValidationError, loadEnv, parseEnvFileContent, resolveEnv } from '../src/config/env';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'codace-env-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('parseEnvFileContent', () => {
  test('faz parsing de comentários, linhas vazias, export e aspas', () => {
    const parsed = parseEnvFileContent(`
      # Comentário inicial
      APP_ENV=development
      export DISCORD_CLIENT_ID="123456789012345678"
      GUILD_ID='987654321098765432'
      DATABASE_URL=postgresql://user:pass@localhost:5432/db # comentário inline
    `);

    expect(parsed).toEqual({
      APP_ENV: 'development',
      DISCORD_CLIENT_ID: '123456789012345678',
      GUILD_ID: '987654321098765432',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
    });
  });
});

describe('resolveEnv & loadEnv', () => {
  test('carrega .env.development ou .env.production conforme APP_ENV/NODE_ENV', () => {
    const dir = createTempDir();

    writeFileSync(
      path.join(dir, '.env.development'),
      [
        'APP_ENV=development',
        'DISCORD_TOKEN=dev-secret-token',
        'DISCORD_CLIENT_ID=111111111111111111',
        'GUILD_ID=222222222222222222',
        'DATABASE_URL=postgresql://postgres:devpass@localhost:5432/codace_dev',
        'ADMIN_ROLE_IDS=333333333333333333, 444444444444444444',
      ].join('\n'),
    );

    writeFileSync(
      path.join(dir, '.env.production'),
      [
        'APP_ENV=production',
        'DISCORD_TOKEN=prod-secret-token',
        'DISCORD_CLIENT_ID=555555555555555555',
        'GUILD_ID=666666666666666666',
        'DATABASE_URL=postgresql://postgres:prodpass@db.internal:5432/codace_prod',
        'ADMIN_ROLE_IDS=777777777777777777',
      ].join('\n'),
    );

    const devConfig = loadEnv({ cwd: dir, processEnv: { APP_ENV: 'development' } });
    expect(devConfig.APP_ENV).toBe('development');
    expect(devConfig.GUILD_ID).toBe('222222222222222222');
    expect(devConfig.ADMIN_ROLE_IDS).toEqual(['333333333333333333', '444444444444444444']);
    expect(devConfig.LOG_LEVEL).toBe('debug');

    const prodConfig = loadEnv({ cwd: dir, processEnv: { NODE_ENV: 'production' } });
    expect(prodConfig.APP_ENV).toBe('production');
    expect(prodConfig.GUILD_ID).toBe('666666666666666666');
    expect(prodConfig.ADMIN_ROLE_IDS).toEqual(['777777777777777777']);
    expect(prodConfig.LOG_LEVEL).toBe('info');
  });

  test('garante precedência de variáveis já definidas no processo do sistema operacional', () => {
    const dir = createTempDir();

    writeFileSync(
      path.join(dir, '.env.production'),
      [
        'APP_ENV=production',
        'DISCORD_TOKEN=file-token',
        'DISCORD_CLIENT_ID=555555555555555555',
        'GUILD_ID=666666666666666666',
        'DATABASE_URL=postgresql://postgres:filepass@localhost:5432/codace_prod',
        'ADMIN_ROLE_IDS=777777777777777777',
        'LOG_LEVEL=warn',
      ].join('\n'),
    );

    const resolved = resolveEnv(
      {
        APP_ENV: 'production',
        DISCORD_TOKEN: 'os-env-token',
        LOG_LEVEL: 'error',
      },
      { cwd: dir },
    );

    expect(resolved.DISCORD_TOKEN).toBe('os-env-token');
    expect(resolved.LOG_LEVEL).toBe('error');

    const loaded = loadEnv({
      cwd: dir,
      processEnv: {
        APP_ENV: 'production',
        DISCORD_TOKEN: 'os-env-token',
        LOG_LEVEL: 'error',
      },
    });
    expect(loaded.DISCORD_TOKEN).toBe('os-env-token');
    expect(loaded.LOG_LEVEL).toBe('error');
  });

  test('rejeita ADMIN_ROLE_IDS vazio ou com snowflake inválido', () => {
    const dir = createTempDir();

    expect(() =>
      loadEnv({
        cwd: dir,
        processEnv: {
          APP_ENV: 'development',
          DISCORD_TOKEN: 'token',
          DISCORD_CLIENT_ID: '111111111111111111',
          GUILD_ID: '222222222222222222',
          DATABASE_URL: 'postgresql://postgres:pass@localhost:5432/db',
          ADMIN_ROLE_IDS: ' , ',
        },
      }),
    ).toThrow(EnvValidationError);

    expect(() =>
      loadEnv({
        cwd: dir,
        processEnv: {
          APP_ENV: 'development',
          DISCORD_TOKEN: 'token',
          DISCORD_CLIENT_ID: '111111111111111111',
          GUILD_ID: '222222222222222222',
          DATABASE_URL: 'postgresql://postgres:pass@localhost:5432/db',
          ADMIN_ROLE_IDS: '111111111111111111,not-a-snowflake',
        },
      }),
    ).toThrow(EnvValidationError);
  });

  test('falha fail-fast sem vazar DISCORD_TOKEN ou DATABASE_URL nas mensagens de erro', () => {
    const dir = createTempDir();
    const secretToken = 'MTIzNDU2Nzg5MDEyMzQ1Njc4.super.secret.discord.token';
    const invalidDatabaseUrl = 'mysql://super_secret_user:super_secret_password@prod.db:3306/app';

    let caughtError: unknown;
    try {
      loadEnv({
        cwd: dir,
        processEnv: {
          APP_ENV: 'invalid-env',
          DISCORD_TOKEN: secretToken,
          DISCORD_CLIENT_ID: 'invalid-client',
          GUILD_ID: '222222222222222222',
          DATABASE_URL: invalidDatabaseUrl,
          ADMIN_ROLE_IDS: 'bad-role',
        },
      });
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(EnvValidationError);
    const err = caughtError as EnvValidationError;
    const serialized = `${err.message} ${JSON.stringify(err.issues)}`;

    expect(serialized).not.toContain(secretToken);
    expect(serialized).not.toContain('super_secret_password');
    expect(serialized).not.toContain(invalidDatabaseUrl);
    expect(serialized).not.toContain('invalid-env');
    expect(err.issues.some((issue) => issue.path === 'DATABASE_URL')).toBe(true);
    expect(err.issues.some((issue) => issue.path === 'DISCORD_CLIENT_ID')).toBe(true);
    expect(err.issues.some((issue) => issue.path === 'ADMIN_ROLE_IDS')).toBe(true);
  });
});
