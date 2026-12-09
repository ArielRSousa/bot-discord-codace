-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "FrequencyType" AS ENUM ('DAILY', 'WEEKLY_DAYS');

-- CreateEnum
CREATE TYPE "CycleStatus" AS ENUM ('ACTIVE', 'EXHAUSTED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "PublicationStatus" AS ENUM ('OPEN', 'CLOSED', 'FAILED');

-- CreateEnum
CREATE TYPE "WeeklyPeriodStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateTable
CREATE TABLE "quiz_configs" (
    "id" SERIAL NOT NULL,
    "guild_id" TEXT NOT NULL,
    "quiz_channel_id" TEXT NOT NULL,
    "ops_channel_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "frequency_type" "FrequencyType" NOT NULL DEFAULT 'DAILY',
    "days_of_week" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "publish_time" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
    "answer_deadline_minutes" INTEGER NOT NULL DEFAULT 1440,
    "points_per_correct" INTEGER NOT NULL DEFAULT 10,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "quiz_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "questions" (
    "id" SERIAL NOT NULL,
    "prompt" TEXT NOT NULL,
    "correct_option_index" INTEGER NOT NULL,
    "explanation" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "author_discord_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_options" (
    "id" SERIAL NOT NULL,
    "question_id" INTEGER NOT NULL,
    "option_index" INTEGER NOT NULL,
    "label" TEXT NOT NULL,

    CONSTRAINT "question_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_cycles" (
    "id" SERIAL NOT NULL,
    "cycle_number" INTEGER NOT NULL,
    "status" "CycleStatus" NOT NULL DEFAULT 'ACTIVE',
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(3),
    "exhausted_notified_at" TIMESTAMPTZ(3),

    CONSTRAINT "quiz_cycles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_publications" (
    "id" SERIAL NOT NULL,
    "cycle_id" INTEGER NOT NULL,
    "question_id" INTEGER NOT NULL,
    "weekly_period_id" INTEGER NOT NULL,
    "scheduled_for" TIMESTAMPTZ(3) NOT NULL,
    "published_at" TIMESTAMPTZ(3),
    "closes_at" TIMESTAMPTZ(3) NOT NULL,
    "closed_at" TIMESTAMPTZ(3),
    "status" "PublicationStatus" NOT NULL DEFAULT 'OPEN',
    "discord_channel_id" TEXT NOT NULL,
    "discord_message_id" TEXT,
    "snapshot_prompt" TEXT NOT NULL,
    "snapshot_options_json" JSONB NOT NULL,
    "snapshot_correct_option_index" INTEGER NOT NULL,
    "snapshot_explanation" TEXT,
    "snapshot_points" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "quiz_publications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_answers" (
    "id" SERIAL NOT NULL,
    "publication_id" INTEGER NOT NULL,
    "discord_user_id" TEXT NOT NULL,
    "selected_option_index" INTEGER NOT NULL,
    "is_correct" BOOLEAN NOT NULL,
    "points_awarded" INTEGER NOT NULL,
    "answered_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quiz_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weekly_periods" (
    "id" SERIAL NOT NULL,
    "week_start" TIMESTAMPTZ(3) NOT NULL,
    "week_end" TIMESTAMPTZ(3) NOT NULL,
    "timezone" TEXT NOT NULL,
    "status" "WeeklyPeriodStatus" NOT NULL DEFAULT 'OPEN',
    "closed_at" TIMESTAMPTZ(3),
    "summary_message_id" TEXT,

    CONSTRAINT "weekly_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weekly_scores" (
    "id" SERIAL NOT NULL,
    "weekly_period_id" INTEGER NOT NULL,
    "discord_user_id" TEXT NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,
    "correct_count" INTEGER NOT NULL DEFAULT 0,
    "answer_count" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "weekly_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "missed_schedule_logs" (
    "id" SERIAL NOT NULL,
    "scheduled_for" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "details" TEXT,
    "detected_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notified_at" TIMESTAMPTZ(3),

    CONSTRAINT "missed_schedule_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "quiz_configs_guild_id_key" ON "quiz_configs"("guild_id");

-- CreateIndex
CREATE INDEX "questions_is_active_id_idx" ON "questions"("is_active", "id");

-- CreateIndex
CREATE INDEX "question_options_question_id_idx" ON "question_options"("question_id");

-- CreateIndex
CREATE UNIQUE INDEX "question_options_question_id_option_index_key" ON "question_options"("question_id", "option_index");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_cycles_cycle_number_key" ON "quiz_cycles"("cycle_number");

-- CreateIndex
CREATE INDEX "quiz_cycles_status_idx" ON "quiz_cycles"("status");

-- CreateIndex
CREATE INDEX "quiz_publications_cycle_id_idx" ON "quiz_publications"("cycle_id");

-- CreateIndex
CREATE INDEX "quiz_publications_question_id_idx" ON "quiz_publications"("question_id");

-- CreateIndex
CREATE INDEX "quiz_publications_weekly_period_id_idx" ON "quiz_publications"("weekly_period_id");

-- CreateIndex
CREATE INDEX "quiz_publications_status_closes_at_idx" ON "quiz_publications"("status", "closes_at");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_publications_scheduled_for_key" ON "quiz_publications"("scheduled_for");

-- CreateIndex
CREATE INDEX "quiz_answers_publication_id_idx" ON "quiz_answers"("publication_id");

-- CreateIndex
CREATE INDEX "quiz_answers_discord_user_id_idx" ON "quiz_answers"("discord_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_answers_publication_id_discord_user_id_key" ON "quiz_answers"("publication_id", "discord_user_id");

-- CreateIndex
CREATE INDEX "weekly_periods_status_week_end_idx" ON "weekly_periods"("status", "week_end");

-- CreateIndex
CREATE UNIQUE INDEX "weekly_periods_week_start_key" ON "weekly_periods"("week_start");

-- CreateIndex
CREATE INDEX "weekly_scores_weekly_period_id_points_idx" ON "weekly_scores"("weekly_period_id", "points" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "weekly_scores_weekly_period_id_discord_user_id_key" ON "weekly_scores"("weekly_period_id", "discord_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "missed_schedule_logs_scheduled_for_key" ON "missed_schedule_logs"("scheduled_for");

-- AddForeignKey
ALTER TABLE "question_options" ADD CONSTRAINT "question_options_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_publications" ADD CONSTRAINT "quiz_publications_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "quiz_cycles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_publications" ADD CONSTRAINT "quiz_publications_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_publications" ADD CONSTRAINT "quiz_publications_weekly_period_id_fkey" FOREIGN KEY ("weekly_period_id") REFERENCES "weekly_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_answers" ADD CONSTRAINT "quiz_answers_publication_id_fkey" FOREIGN KEY ("publication_id") REFERENCES "quiz_publications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_scores" ADD CONSTRAINT "weekly_scores_weekly_period_id_fkey" FOREIGN KEY ("weekly_period_id") REFERENCES "weekly_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Domain CHECK constraints
ALTER TABLE "quiz_configs"
  ADD CONSTRAINT "quiz_configs_answer_deadline_minutes_check" CHECK ("answer_deadline_minutes" > 0),
  ADD CONSTRAINT "quiz_configs_points_per_correct_check" CHECK ("points_per_correct" >= 0);

ALTER TABLE "questions"
  ADD CONSTRAINT "questions_correct_option_index_check" CHECK ("correct_option_index" >= 0);

ALTER TABLE "question_options"
  ADD CONSTRAINT "question_options_option_index_check" CHECK ("option_index" >= 0);

ALTER TABLE "quiz_publications"
  ADD CONSTRAINT "quiz_publications_snapshot_correct_option_index_check" CHECK ("snapshot_correct_option_index" >= 0),
  ADD CONSTRAINT "quiz_publications_snapshot_points_check" CHECK ("snapshot_points" >= 0),
  ADD CONSTRAINT "quiz_publications_closes_after_scheduled_check" CHECK ("closes_at" > "scheduled_for");

ALTER TABLE "quiz_answers"
  ADD CONSTRAINT "quiz_answers_selected_option_index_check" CHECK ("selected_option_index" >= 0),
  ADD CONSTRAINT "quiz_answers_points_awarded_check" CHECK ("points_awarded" >= 0);

ALTER TABLE "weekly_periods"
  ADD CONSTRAINT "weekly_periods_week_end_after_start_check" CHECK ("week_end" > "week_start");

ALTER TABLE "weekly_scores"
  ADD CONSTRAINT "weekly_scores_points_check" CHECK ("points" >= 0),
  ADD CONSTRAINT "weekly_scores_correct_count_check" CHECK ("correct_count" >= 0),
  ADD CONSTRAINT "weekly_scores_answer_count_check" CHECK ("answer_count" >= 0);
