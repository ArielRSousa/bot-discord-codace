export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type LogEnvironment = 'development' | 'production';

export interface LogOutput {
  log: (line: string) => void;
  error: (line: string) => void;
}

export interface Logger {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export interface CreateLoggerOptions {
  env?: LogEnvironment;
  level?: LogLevel;
  secrets?: ReadonlyArray<string>;
  output?: LogOutput;
  context?: Record<string, unknown>;
}

export interface SanitizedError {
  name: string;
  message: string;
  code?: string;
  isOperational?: boolean;
  stack?: string;
  cause?: unknown;
}

const REDACTED = '[REDACTED]';

const LOG_LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_NORMALIZED = new Set([
  'discordtoken',
  'token',
  'bottoken',
  'accesstoken',
  'refreshtoken',
  'databaseurl',
  'connectionstring',
  'password',
  'passwd',
  'secret',
  'secretkey',
  'privatekey',
  'authorization',
  'cookie',
  'setcookie',
  'apikey',
  'xapikey',
]);

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_NORMALIZED.has(normalizeKey(key));
}

function redactString(input: string, secretValues: ReadonlyArray<string>): string {
  let result = input;

  const sortedSecrets = [...secretValues]
    .filter((secret) => secret.length > 0)
    .sort((a, b) => b.length - a.length);

  for (const secret of sortedSecrets) {
    result = result.split(secret).join(REDACTED);
  }

  result = result.replace(/postgres(?:ql)?:\/\/[^@\s'"]+@/gi, (match) =>
    match.toLowerCase().startsWith('postgresql://')
      ? `postgresql://${REDACTED}@`
      : `postgres://${REDACTED}@`,
  );

  result = result.replace(
    /((?:authorization\s*[:=]\s*|header\s+)(?:Bot|Bearer)\s+)[A-Za-z0-9._~+/-]+=*/gi,
    `$1${REDACTED}`,
  );

  result = result.replace(
    /\b(Bot)\s+(?=[A-Za-z0-9._~+/-]*(?:[0-9._~+/=-]|[A-Z]{2,}|[a-z][A-Z]))[A-Za-z0-9._~+/-]{6,}=*/g,
    `$1 ${REDACTED}`,
  );

  result = result.replace(/\b(Bearer)\s+[A-Za-z0-9._~+/-]+=*/gi, `$1 ${REDACTED}`);

  return result;
}

function redactRecursive(
  value: unknown,
  secretValues: ReadonlyArray<string>,
  seen: WeakSet<object>,
): unknown {
  if (typeof value === 'string') {
    return redactString(value, secretValues);
  }

  if (
    value === null ||
    value === undefined ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }

  if (typeof value === 'bigint') {
    return value.toString();
  }

  if (typeof value === 'symbol' || typeof value === 'function') {
    return String(value);
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString();
  }

  if (value instanceof Error) {
    return sanitizeErrorInternal(value, secretValues, seen);
  }

  if (typeof value !== 'object') {
    return String(value);
  }

  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactRecursive(item, secretValues, seen));
  }

  const output: Record<string, unknown> = {};
  for (const [key, entryValue] of Object.entries(value)) {
    if (isSensitiveKey(key)) {
      output[key] = REDACTED;
    } else {
      output[key] = redactRecursive(entryValue, secretValues, seen);
    }
  }
  return output;
}

function sanitizeErrorInternal(
  error: unknown,
  secretValues: ReadonlyArray<string>,
  seen: WeakSet<object>,
): SanitizedError {
  if (error instanceof Error) {
    if (seen.has(error)) {
      return {
        name: error.name || 'Error',
        message: '[Circular]',
      };
    }
    seen.add(error);

    const record = error as Error & {
      code?: unknown;
      isOperational?: unknown;
      cause?: unknown;
    };

    const sanitized: SanitizedError = {
      name: error.name || 'Error',
      message: redactString(error.message ?? '', secretValues),
    };

    if (typeof record.code === 'string') {
      sanitized.code = record.code;
    }

    if (typeof record.isOperational === 'boolean') {
      sanitized.isOperational = record.isOperational;
    }

    if (typeof error.stack === 'string') {
      sanitized.stack = redactString(error.stack, secretValues);
    }

    if (record.cause !== undefined) {
      sanitized.cause = redactRecursive(record.cause, secretValues, seen);
    }

    return sanitized;
  }

  if (typeof error === 'object' && error !== null) {
    const redacted = redactRecursive(error, secretValues, seen) as Record<string, unknown>;
    return {
      name: typeof redacted.name === 'string' ? redacted.name : 'UnknownError',
      message:
        typeof redacted.message === 'string'
          ? redacted.message
          : redactString(JSON.stringify(redacted), secretValues),
      ...(typeof redacted.code === 'string' ? { code: redacted.code } : {}),
      ...(typeof redacted.isOperational === 'boolean'
        ? { isOperational: redacted.isOperational }
        : {}),
    };
  }

  return {
    name: 'UnknownError',
    message: redactString(String(error), secretValues),
  };
}

export function redactSensitiveData(
  value: unknown,
  secretValues: ReadonlyArray<string> = [],
): unknown {
  return redactRecursive(value, secretValues, new WeakSet<object>());
}

export function sanitizeError(
  error: unknown,
  secretValues: ReadonlyArray<string> = [],
): SanitizedError {
  return sanitizeErrorInternal(error, secretValues, new WeakSet<object>());
}

export function createLogger(options?: CreateLoggerOptions): Logger {
  const env: LogEnvironment = options?.env ?? 'development';
  const minLevel: LogLevel = options?.level ?? (env === 'production' ? 'info' : 'debug');
  const secrets = options?.secrets ?? [];
  const baseContext = options?.context;
  const output: LogOutput = options?.output ?? {
    log: (line: string) => console.log(line),
    error: (line: string) => console.error(line),
  };

  function emit(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
    if (LOG_LEVEL_WEIGHT[level] < LOG_LEVEL_WEIGHT[minLevel]) {
      return;
    }

    const timestamp = new Date().toISOString();
    const redactedMessage = redactString(message, secrets);
    const mergedMeta =
      baseContext || meta
        ? {
            ...(baseContext ?? {}),
            ...(meta ?? {}),
          }
        : undefined;

    const redactedMeta = mergedMeta
      ? (redactSensitiveData(mergedMeta, secrets) as Record<string, unknown>)
      : undefined;

    const writer = level === 'error' ? output.error : output.log;

    if (env === 'production') {
      const payload: Record<string, unknown> = {
        timestamp,
        level,
        message: redactedMessage,
        ...(redactedMeta ?? {}),
      };
      writer(JSON.stringify(payload));
      return;
    }

    const metaSuffix =
      redactedMeta && Object.keys(redactedMeta).length > 0
        ? ` ${JSON.stringify(redactedMeta)}`
        : '';
    writer(`[${timestamp}] [${level.toUpperCase()}] ${redactedMessage}${metaSuffix}`);
  }

  return {
    debug: (message, meta) => emit('debug', message, meta),
    info: (message, meta) => emit('info', message, meta),
    warn: (message, meta) => emit('warn', message, meta),
    error: (message, meta) => emit('error', message, meta),
  };
}
