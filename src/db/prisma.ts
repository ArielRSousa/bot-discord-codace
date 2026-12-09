import { PrismaClient } from '@prisma/client';
import { InfrastructureError } from '../domain/errors';

export interface PrismaLifecycleClient {
  $connect(): Promise<void>;
  $disconnect(): Promise<void>;
}

/**
 * Cria uma instância do PrismaClient com logging restrito a erros,
 * evitando exposição de queries ou parâmetros em logs de produção.
 */
export function createPrismaClient(databaseUrl: string): PrismaClient {
  if (!databaseUrl || databaseUrl.trim().length === 0) {
    throw new InfrastructureError('URL de conexão com o PostgreSQL não informada.');
  }

  return new PrismaClient({
    datasources: {
      db: {
        url: databaseUrl,
      },
    },
    log: ['error'],
  });
}

/**
 * Estabelece a conexão inicial com o PostgreSQL encapsulando falhas
 * sem expor credenciais ou strings de conexão.
 */
export async function connectDatabase(prisma: PrismaLifecycleClient): Promise<void> {
  try {
    await prisma.$connect();
  } catch {
    throw new InfrastructureError('Falha ao conectar ao PostgreSQL.');
  }
}

/**
 * Encerra a conexão com o PostgreSQL encapsulando falhas
 * sem expor credenciais ou strings de conexão.
 */
export async function disconnectDatabase(prisma: PrismaLifecycleClient): Promise<void> {
  try {
    await prisma.$disconnect();
  } catch {
    throw new InfrastructureError('Falha ao encerrar conexão com o PostgreSQL.');
  }
}
