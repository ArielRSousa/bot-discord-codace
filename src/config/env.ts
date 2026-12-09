import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const SNOWFLAKE_REGEX = /^\d{17,20}$/;

export interface EnvValidationIssue {
  readonly path: string;
  readonly message: string;
}

export class EnvValidationError extends Error {
  readonly issues: ReadonlyArray<EnvValidationIssue>;

  constructor(issues: ReadonlyArray<EnvValidationIssue>) {
    const formatted = issues.map((issue) => `- ${issue.path}: ${issue.message}`).join('\n');
    super(`Falha na validação das variáveis de ambiente:\n${formatted}`);
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

export function parseEnvFileContent(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const withoutExport = trimmed.startsWith('export ') ? trimmed.slice(7).trimStart() : trimmed;
    const eqIndex = withoutExport.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }

    const key = withoutExport.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue;
    }

    let rawValue = withoutExport.slice(eqIndex + 1).trim();

    if (
      (rawValue.startsWith('"') && rawValue.endsWith('"') && rawValue.length >= 2) ||
      (rawValue.startsWith("'") && rawValue.endsWith("'") && rawValue.length >= 2)
    ) {
      const quote = rawValue[0];
      const inner = rawValue.slice(1, -1);
      if (quote === '"') {
        rawValue = inner
          .replace(/\\n/g, '\n')
          .replace(/\\r/g, '\r')
          .replace(/\\t/g, '\t')
          .replace(/\\"/g, '"')
          .replace(/\\\\/g, '\\');
      } else {
        rawValue = inner;
      }
    } else {
      const inlineCommentIndex = rawValue.search(/\s+#/);
      if (inlineCommentIndex !== -1) {
        rawValue = rawValue.slice(0, inlineCommentIndex).trimEnd();
      }
    }

    result[key] = rawValue;
  }

  return result;
}

export interface ResolveEnvOptions {
  cwd?: string;
}

export function resolveEnv(
  processEnv: Record<string, string | undefined>,
  options?: ResolveEnvOptions,
): Record<string, string | undefined> {
  const rawTargetEnv = processEnv.APP_ENV?.trim() || processEnv.NODE_ENV?.trim() || 'development';
  const cwd = options?.cwd ?? process.cwd();
  const envFilePath = path.join(cwd, `.env.${rawTargetEnv}`);

  const merged: Record<string, string | undefined> = {};

  if (existsSync(envFilePath)) {
    const content = readFileSync(envFilePath, 'utf8');
    const parsedFile = parseEnvFileContent(content);
    for (const [key, value] of Object.entries(parsedFile)) {
      merged[key] = value;
    }
  }

  for (const [key, value] of Object.entries(processEnv)) {
    if (value !== undefined) {
      merged[key] = value;
    }
  }

  return merged;
}

const emptyToUndefined = (value: unknown): unknown => {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
};

const snowflakeSchema = z
  .string({ required_error: 'Variável obrigatória ausente' })
  .trim()
  .regex(SNOWFLAKE_REGEX, 'Deve ser um Discord Snowflake válido (17 a 20 dígitos)');

const optionalSnowflakeSchema = z.preprocess(emptyToUndefined, snowflakeSchema.optional());

export const envSchema = z
  .object({
    APP_ENV: z.preprocess(
      emptyToUndefined,
      z
        .enum(['development', 'production'], {
          message: "Deve ser 'development' ou 'production'",
        })
        .default('development'),
    ),
    NODE_ENV: z.preprocess(
      emptyToUndefined,
      z
        .enum(['development', 'production', 'test'], {
          message: "Deve ser 'development', 'production' ou 'test'",
        })
        .optional(),
    ),
    DISCORD_TOKEN: z
      .string({ required_error: 'Variável obrigatória ausente' })
      .trim()
      .min(1, 'Não pode ser vazio'),
    DISCORD_CLIENT_ID: snowflakeSchema,
    GUILD_ID: snowflakeSchema,
    DATABASE_URL: z
      .string({ required_error: 'Variável obrigatória ausente' })
      .trim()
      .url('Deve ser uma URL válida')
      .refine(
        (value) => value.startsWith('postgres://') || value.startsWith('postgresql://'),
        'Deve iniciar com postgres:// ou postgresql://',
      ),
    ADMIN_ROLE_IDS: z
      .string({ required_error: 'Variável obrigatória ausente' })
      .trim()
      .min(1, 'Deve conter ao menos um ID de cargo administrativo')
      .transform((value, ctx): string[] => {
        const items = value
          .split(',')
          .map((item) => item.trim())
          .filter((item) => item.length > 0);

        if (items.length === 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Deve conter ao menos um ID de cargo administrativo válido',
          });
          return z.NEVER;
        }

        const hasInvalid = items.some((item) => !SNOWFLAKE_REGEX.test(item));
        if (hasInvalid) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Todos os IDs devem ser Discord Snowflakes válidos (17 a 20 dígitos)',
          });
          return z.NEVER;
        }

        return Array.from(new Set(items));
      }),
    QUIZ_CHANNEL_ID: optionalSnowflakeSchema,
    OPS_CHANNEL_ID: optionalSnowflakeSchema,
    LOG_LEVEL: z.preprocess(
      emptyToUndefined,
      z
        .enum(['debug', 'info', 'warn', 'error'], {
          message: "Deve ser 'debug', 'info', 'warn' ou 'error'",
        })
        .optional(),
    ),
  })
  .transform((data) => ({
    ...data,
    LOG_LEVEL: data.LOG_LEVEL ?? (data.APP_ENV === 'production' ? 'info' : 'debug'),
  }));

export type AppEnvConfig = Readonly<z.infer<typeof envSchema>>;

export interface LoadEnvOptions {
  cwd?: string;
  processEnv?: Record<string, string | undefined>;
}

export function loadEnv(options?: LoadEnvOptions): AppEnvConfig {
  const resolved = resolveEnv(options?.processEnv ?? process.env, { cwd: options?.cwd });
  const parsed = envSchema.safeParse(resolved);

  if (!parsed.success) {
    const issues: EnvValidationIssue[] = parsed.error.issues.map((issue) => ({
      path: issue.path.length > 0 ? issue.path.join('.') : 'env',
      message: issue.message,
    }));
    throw new EnvValidationError(issues);
  }

  return Object.freeze(parsed.data);
}
