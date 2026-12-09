import type {
  HealthCheckPort,
  LoggerPort,
  SystemStatusResult,
} from '../domain/ports';

export interface SystemStatusServiceDeps {
  readonly appEnv: 'development' | 'production';
  readonly guildId: string;
  readonly healthCheck: HealthCheckPort;
  readonly logger: LoggerPort;
}

export class SystemStatusService {
  private readonly appEnv: 'development' | 'production';
  private readonly guildId: string;
  private readonly healthCheck: HealthCheckPort;
  private readonly logger: LoggerPort;

  constructor(deps: SystemStatusServiceDeps) {
    this.appEnv = deps.appEnv;
    this.guildId = deps.guildId;
    this.healthCheck = deps.healthCheck;
    this.logger = deps.logger;
  }

  async getStatus(): Promise<SystemStatusResult> {
    const uptimeSeconds = Math.floor(process.uptime());

    try {
      const health = await this.healthCheck.checkHealth();
      const result: SystemStatusResult = {
        appEnv: this.appEnv,
        guildId: this.guildId,
        databaseOk: health.ok,
        latencyMs: health.latencyMs,
        uptimeSeconds,
      };

      this.logger.debug('Status operacional consultado', {
        appEnv: result.appEnv,
        guildId: result.guildId,
        databaseOk: result.databaseOk,
        latencyMs: result.latencyMs,
        uptimeSeconds: result.uptimeSeconds,
      });

      return result;
    } catch (error) {
      this.logger.error('Falha ao consultar saúde do banco de dados', {
        appEnv: this.appEnv,
        guildId: this.guildId,
        error,
      });

      return {
        appEnv: this.appEnv,
        guildId: this.guildId,
        databaseOk: false,
        latencyMs: -1,
        uptimeSeconds,
      };
    }
  }
}
