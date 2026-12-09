import { InfrastructureError } from '../domain/errors';

export interface DatabasePingClient {
  $queryRaw(strings: TemplateStringsArray, ...values: unknown[]): Promise<unknown>;
}

export interface HealthCheckResult {
  ok: boolean;
  latencyMs: number;
}

/**
 * Repositório dedicado à verificação de conectividade com o PostgreSQL,
 * isolando erros de driver/conexão atrás de InfrastructureError.
 */
export class HealthRepository {
  constructor(private readonly db: DatabasePingClient) {}

  async checkHealth(): Promise<HealthCheckResult> {
    const startedAt = performance.now();

    try {
      await this.db.$queryRaw`SELECT 1`;
      const latencyMs = Math.max(0, Number((performance.now() - startedAt).toFixed(2)));
      return {
        ok: true,
        latencyMs,
      };
    } catch {
      throw new InfrastructureError('Falha ao verificar conectividade com o PostgreSQL.');
    }
  }
}
