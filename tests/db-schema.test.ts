import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import { createPrismaClient, connectDatabase, disconnectDatabase } from '../src/db/prisma';
import { InfrastructureError } from '../src/domain/errors';
import { HealthRepository, type DatabasePingClient } from '../src/repositories/health.repository';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

describe('Modelagem Prisma e Migração Inicial 0001_init', () => {
  it('prisma/schema.prisma define os 9 modelos do MVP com Timestamptz(3), Question.id autoincremental e chaves únicas', () => {
    const schema = readFileSync(path.join(ROOT_DIR, 'prisma/schema.prisma'), 'utf8');

    const expectedModels = [
      'model QuizConfig',
      'model Question',
      'model QuestionOption',
      'model QuizCycle',
      'model QuizPublication',
      'model QuizAnswer',
      'model WeeklyPeriod',
      'model WeeklyScore',
      'model MissedScheduleLog',
    ];

    for (const modelDecl of expectedModels) {
      expect(schema).toContain(modelDecl);
    }

    expect(schema).toContain('@db.Timestamptz(3)');
    expect(schema).toMatch(/model Question\s*\{[\s\S]*?id\s+Int\s+@id\s+@default\(autoincrement\(\)\)/);
    expect(schema).toMatch(/model QuizAnswer\s*\{[\s\S]*?@@unique\(\[publicationId,\s*discordUserId\]\)/);
    expect(schema).toMatch(/model QuizPublication\s*\{[\s\S]*?@@unique\(\[scheduledFor\]\)/);
    expect(schema).toMatch(/model WeeklyPeriod\s*\{[\s\S]*?@@unique\(\[weekStart\]\)/);
    expect(schema).toContain('onDelete: Restrict');
    expect(schema).toContain('onDelete: Cascade');
  });

  it('prisma/migrations/0001_init/migration.sql declara constraints CHECK, UNIQUE, FOREIGN KEY e índices de FK/filtros quentes', () => {
    const migrationSql = readFileSync(
      path.join(ROOT_DIR, 'prisma/migrations/0001_init/migration.sql'),
      'utf8',
    );

    expect(migrationSql).toContain('CREATE TABLE "quiz_configs"');
    expect(migrationSql).toContain('CREATE TABLE "questions"');
    expect(migrationSql).toContain('CREATE TABLE "question_options"');
    expect(migrationSql).toContain('CREATE TABLE "quiz_cycles"');
    expect(migrationSql).toContain('CREATE TABLE "quiz_publications"');
    expect(migrationSql).toContain('CREATE TABLE "quiz_answers"');
    expect(migrationSql).toContain('CREATE TABLE "weekly_periods"');
    expect(migrationSql).toContain('CREATE TABLE "weekly_scores"');
    expect(migrationSql).toContain('CREATE TABLE "missed_schedule_logs"');

    // Constraints CHECK de domínio
    expect(migrationSql).toContain('CHECK ("answer_deadline_minutes" > 0)');
    expect(migrationSql).toContain('CHECK ("points_per_correct" >= 0)');
    expect(migrationSql).toContain('CHECK ("correct_option_index" >= 0)');
    expect(migrationSql).toContain('CHECK ("option_index" >= 0)');
    expect(migrationSql).toContain('CHECK ("snapshot_correct_option_index" >= 0)');
    expect(migrationSql).toContain('CHECK ("snapshot_points" >= 0)');
    expect(migrationSql).toContain('CHECK ("closes_at" > "scheduled_for")');
    expect(migrationSql).toContain('CHECK ("selected_option_index" >= 0)');
    expect(migrationSql).toContain('CHECK ("points_awarded" >= 0)');
    expect(migrationSql).toContain('CHECK ("week_end" > "week_start")');
    expect(migrationSql).toContain('CHECK ("points" >= 0)');
    expect(migrationSql).toContain('CHECK ("correct_count" >= 0)');
    expect(migrationSql).toContain('CHECK ("answer_count" >= 0)');

    // Chaves únicas e FKs
    expect(migrationSql).toContain('UNIQUE INDEX "quiz_answers_publication_id_discord_user_id_key"');
    expect(migrationSql).toContain('UNIQUE INDEX "quiz_publications_scheduled_for_key"');
    expect(migrationSql).toContain('UNIQUE INDEX "weekly_periods_week_start_key"');
    expect(migrationSql).toContain('ON DELETE RESTRICT ON UPDATE CASCADE');
    expect(migrationSql).toContain('ON DELETE CASCADE ON UPDATE CASCADE');

    // Índices em FKs e filtros quentes
    expect(migrationSql).toContain('CREATE INDEX "questions_is_active_id_idx"');
    expect(migrationSql).toContain('CREATE INDEX "quiz_publications_status_closes_at_idx"');
    expect(migrationSql).toContain('CREATE INDEX "weekly_scores_weekly_period_id_points_idx"');
  });
});

describe('Camada de Persistência (src/db/prisma.ts e HealthRepository)', () => {
  it('createPrismaClient é compatível estruturalmente com HealthRepository', () => {
    const client = createPrismaClient('postgresql://user:secret@localhost:5432/codace_test');
    const repo = new HealthRepository(client);
    expect(repo).toBeInstanceOf(HealthRepository);
  });

  it('HealthRepository.checkHealth executa SELECT 1 e retorna { ok: true, latencyMs }', async () => {
    let executedQuery = '';
    const mockDb: DatabasePingClient = {
      async $queryRaw(strings: TemplateStringsArray): Promise<unknown> {
        executedQuery = strings.join('?');
        return [{ '?column?': 1 }];
      },
    };

    const repo = new HealthRepository(mockDb);
    const result = await repo.checkHealth();

    expect(executedQuery.trim()).toBe('SELECT 1');
    expect(result.ok).toBe(true);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('HealthRepository.checkHealth encapsula falhas de banco em InfrastructureError sem vazar DATABASE_URL ou credenciais', async () => {
    const leakedUrl = 'postgresql://user:secret@localhost:5432/db';
    const mockDb: DatabasePingClient = {
      async $queryRaw(): Promise<unknown> {
        throw new Error(`P1001: Can't reach database server at ${leakedUrl}`);
      },
    };

    const repo = new HealthRepository(mockDb);

    let caughtError: unknown;
    try {
      await repo.checkHealth();
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(InfrastructureError);
    const infraError = caughtError as InfrastructureError;
    const serialized = JSON.stringify({
      name: infraError.name,
      message: infraError.message,
      code: infraError.code,
      stack: infraError.stack,
      cause: infraError.cause,
    });

    expect(infraError.message).not.toContain('secret');
    expect(infraError.message).not.toContain('postgresql://');
    expect(serialized).not.toContain(leakedUrl);
    expect(serialized).not.toContain('secret');
  });

  it('connectDatabase e disconnectDatabase encapsulam falhas sem vazar credenciais', async () => {
    const leakedUrl = 'postgresql://admin:supersecret@db.internal:5432/prod';
    const failingClient = {
      async $connect(): Promise<void> {
        throw new Error(`Connection error for ${leakedUrl}`);
      },
      async $disconnect(): Promise<void> {
        throw new Error(`Disconnect error for ${leakedUrl}`);
      },
    };

    await expect(connectDatabase(failingClient)).rejects.toBeInstanceOf(InfrastructureError);
    await expect(disconnectDatabase(failingClient)).rejects.toBeInstanceOf(InfrastructureError);

    try {
      await connectDatabase(failingClient);
    } catch (error) {
      expect(error).toBeInstanceOf(InfrastructureError);
      expect((error as InfrastructureError).message).not.toContain('supersecret');
      expect((error as InfrastructureError).message).not.toContain('postgresql://');
    }
  });
});
