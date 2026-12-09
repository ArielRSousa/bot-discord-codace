export interface LoggerPort {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export interface DatabaseHealth {
  readonly ok: boolean;
  readonly latencyMs: number;
}

export interface HealthCheckPort {
  checkHealth(): Promise<DatabaseHealth>;
}

export interface SystemStatusResult {
  readonly appEnv: 'development' | 'production';
  readonly guildId: string;
  readonly databaseOk: boolean;
  readonly latencyMs: number;
  readonly uptimeSeconds: number;
}
