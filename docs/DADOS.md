# Dados e banco — bot-discord-codace

> Criado em 2026-12-09. Regras: modelo antes da primeira migration; migration revisada como mudança de produção.
> ADR de banco: [ADR-001](adr/001-database-model.md).

## Princípios

1. **Instantes sempre em `timestamptz`:** todo instante é armazenado em UTC no PostgreSQL (`@db.Timestamptz(3)`) e convertido para exibição ou cálculo de agenda pelo fuso horário configurado (`timezone`, padrão `America/Sao_Paulo`).
2. **Snapshot imutável por publicação:** `quiz_publications` grava uma cópia completa da pergunta no instante da publicação (`snapshot_prompt`, `snapshot_options_json`, `snapshot_correct_option_index`, `snapshot_explanation`, `snapshot_points`), garantindo que edições ou desativações futuras em `questions` nunca alterem resultados passados.
3. **Unicidade estrita no banco contra race conditions:** cliques simultâneos de um mesmo membro na mesma publicação são barrados pela constraint `UNIQUE (publication_id, discord_user_id)` em `quiz_answers`, e execuções duplicadas do agendador são barradas por `UNIQUE (scheduled_for)` em `quiz_publications` e `missed_schedule_logs`.
4. **Preservação do histórico:** chaves estrangeiras para publicações, respostas, ciclos e períodos semanais usam `ON DELETE RESTRICT`; apenas `question_options` utiliza `ON DELETE CASCADE` para acompanhar a remoção controlada de uma pergunta sem histórico publicado.
5. **ID inteiro autoincremental para perguntas:** `questions.id` utiliza inteiro autoincremental para oferecer ergonomia direta nos comandos administrativos no Discord (`/quiz editar <id>`, `/quiz desativar <id>`).
6. **Evolução controlada por migrações versionadas:** alterações de schema em produção seguem o fluxo expansivo (`expand -> migrate -> contract`), sem edição manual de estado em produção.

## Fluxo dos dados

```mermaid
flowchart LR
  ADMIN[Comandos Admin Discord] --> SVC[Services]
  MEMBER[Interações Membros Discord] --> SVC
  SCHED[Agendador / Fechamento Semanal] --> SVC
  SVC --> REPO[Repositories - Prisma Client]
  REPO --> DB[(PostgreSQL 19 - schema public)]
  DB --> REPO
  REPO --> SVC
  SVC --> DISCORD[Mensagens, Embeds e Ranking no Discord]
```

## Camadas / schemas

| Schema | Guarda | Quem escreve | Quem lê | Regra |
|---|---|---|---|---|
| `public` | Configuração da guilda, banco de perguntas/alternativas, ciclos, publicações com snapshot, respostas, períodos/pontuações semanais e log de falhas de agenda | `src/repositories/*` via `PrismaClient` | `src/repositories/*` via `PrismaClient` | Nenhum outro módulo (`commands`, `services`, `domain`) pode importar `@prisma/client` diretamente |

## Modelo — diagrama

```mermaid
erDiagram
  quiz_configs {
    integer id PK
    text guild_id UK
    text quiz_channel_id
    text ops_channel_id
    boolean is_active
    text frequency_type
    integer_array days_of_week "PostgreSQL int[]"
    text publish_time
    text timezone
    integer answer_deadline_minutes
    integer points_per_correct
    timestamptz created_at
    timestamptz updated_at
  }

  questions ||--|{ question_options : "possui"
  questions ||--o{ quiz_publications : "origina"
  questions {
    integer id PK
    text prompt
    integer correct_option_index
    text explanation
    boolean is_active
    text author_discord_id
    timestamptz created_at
    timestamptz updated_at
  }

  question_options {
    integer id PK
    integer question_id FK
    integer option_index
    text label
  }

  quiz_cycles ||--o{ quiz_publications : "agrupa"
  quiz_cycles {
    integer id PK
    integer cycle_number UK
    text status
    timestamptz started_at
    timestamptz ended_at
    timestamptz exhausted_notified_at
  }

  weekly_periods ||--o{ quiz_publications : "contabiliza"
  weekly_periods ||--o{ weekly_scores : "consolida"
  weekly_periods {
    integer id PK
    timestamptz week_start UK
    timestamptz week_end
    text timezone
    text status
    timestamptz closed_at
    text summary_message_id
  }

  quiz_publications ||--o{ quiz_answers : "recebe"
  quiz_publications {
    integer id PK
    integer cycle_id FK
    integer question_id FK
    integer weekly_period_id FK
    timestamptz scheduled_for UK
    timestamptz published_at
    timestamptz closes_at
    timestamptz closed_at
    text status
    text discord_channel_id
    text discord_message_id
    text snapshot_prompt
    jsonb snapshot_options_json
    integer snapshot_correct_option_index
    text snapshot_explanation
    integer snapshot_points
    timestamptz created_at
    timestamptz updated_at
  }

  quiz_answers {
    integer id PK
    integer publication_id FK
    text discord_user_id
    integer selected_option_index
    boolean is_correct
    integer points_awarded
    timestamptz answered_at
  }

  weekly_scores {
    integer id PK
    integer weekly_period_id FK
    text discord_user_id
    integer points
    integer correct_count
    integer answer_count
    timestamptz updated_at
  }

  missed_schedule_logs {
    integer id PK
    timestamptz scheduled_for UK
    text reason
    text details
    timestamptz detected_at
    timestamptz notified_at
  }
```

## Chaves, constraints e índices

| Tabela | Chave natural (`UNIQUE`) | Constraints | Índices além da PK |
|---|---|---|---|
| `quiz_configs` | `guild_id` | `NOT NULL` em campos obrigatórios; `CHECK (answer_deadline_minutes > 0)`; `CHECK (points_per_correct >= 0)` | `UNIQUE (guild_id)` |
| `questions` | — (identificação por `id` inteiro autoincremental) | `NOT NULL` em `prompt`, `correct_option_index`, `is_active`, `author_discord_id`; `CHECK (correct_option_index >= 0)` | `(is_active, id)` para seleção ordenada de perguntas elegíveis |
| `question_options` | `(question_id, option_index)` | `FK (question_id) -> questions(id) ON DELETE CASCADE`; `CHECK (option_index >= 0)` | `UNIQUE (question_id, option_index)`, `(question_id)` |
| `quiz_cycles` | `cycle_number` | `NOT NULL` em `cycle_number`, `status`, `started_at` | `UNIQUE (cycle_number)`, `(status)` |
| `quiz_publications` | `scheduled_for` | `FK (cycle_id) -> quiz_cycles(id) ON DELETE RESTRICT`; `FK (question_id) -> questions(id) ON DELETE RESTRICT`; `FK (weekly_period_id) -> weekly_periods(id) ON DELETE RESTRICT`; `CHECK (snapshot_correct_option_index >= 0)`; `CHECK (snapshot_points >= 0)`; `CHECK (closes_at > scheduled_for)` | `UNIQUE (scheduled_for)`, `(cycle_id)`, `(question_id)`, `(weekly_period_id)`, `(status, closes_at)` |
| `quiz_answers` | `(publication_id, discord_user_id)` | `FK (publication_id) -> quiz_publications(id) ON DELETE RESTRICT`; `CHECK (selected_option_index >= 0)`; `CHECK (points_awarded >= 0)` | `UNIQUE (publication_id, discord_user_id)`, `(publication_id)`, `(discord_user_id)` |
| `weekly_periods` | `week_start` | `CHECK (week_end > week_start)` | `UNIQUE (week_start)`, `(status, week_end)` |
| `weekly_scores` | `(weekly_period_id, discord_user_id)` | `FK (weekly_period_id) -> weekly_periods(id) ON DELETE RESTRICT`; `CHECK (points >= 0)`; `CHECK (correct_count >= 0)`; `CHECK (answer_count >= 0)` | `UNIQUE (weekly_period_id, discord_user_id)`, `(weekly_period_id, points DESC)` |
| `missed_schedule_logs` | `scheduled_for` | `NOT NULL` em `scheduled_for`, `reason`, `detected_at` | `UNIQUE (scheduled_for)` |

## Regras de carga e validação

| Tema | Regra |
|---|---|
| Idempotência | Publicação de quiz é idempotente por `scheduled_for` em `quiz_publications`; registro de falha de janela é idempotente por `scheduled_for` em `missed_schedule_logs`; resposta do usuário é única por `(publication_id, discord_user_id)` em `quiz_answers`; placar semanal é atualizado por upsert atômico em `(weekly_period_id, discord_user_id)`. |
| Dado inválido | Toda entrada externa (variáveis de ambiente, payloads de comandos Discord, cliques de botão) é validada com Zod na fronteira antes dos services, e regras estruturais são reforçadas por `NOT NULL`, `CHECK` e `FOREIGN KEY` no PostgreSQL. |
| Datas e fuso | Instantes persistidos exclusivamente em `timestamptz` (UTC) via `@db.Timestamptz(3)`; conversão de agenda e exibição utiliza a coluna `timezone` (`America/Sao_Paulo` por padrão). |
| Números | Pontuações, contadores, prazos e índices de alternativas são inteiros (`integer`) não negativos (`>= 0`, com `answer_deadline_minutes > 0`), sem uso de ponto flutuante (`float`/`real`). |

## Volume esperado

| Tabela | Conta | Linhas em 1 ano | Linhas em 3 anos |
|---|---|---|---|
| `quiz_configs` | 1 configuração por servidor Discord | 1 | 1 |
| `questions` | ~20 iniciais + ~5 novas/mês (`20 + 60`) | ~80 | ~200 |
| `question_options` | 4 alternativas por pergunta (`4 × questions`) | ~320 | ~800 |
| `quiz_cycles` | ~365 publicações/ano ÷ ~80 perguntas/ciclo | ~4–5 | ~12–15 |
| `quiz_publications` | 1 publicação/dia × 365 dias | ~365 | ~1.095 |
| `quiz_answers` | 50–200 respostas/dia × 365 dias | ~18.250 – 73.000 | ~54.750 – 219.000 |
| `weekly_periods` | 52 semanas/ano | ~52 | ~157 |
| `weekly_scores` | 50–200 participantes/semana × 52 semanas | ~2.600 – 10.400 | ~7.800 – 31.200 |
| `missed_schedule_logs` | Eventos excepcionais de indisponibilidade (~1/mês no pior caso) | ~0 – 12 | ~0 – 36 |

## Segurança, LGPD e retenção

| Item | Regra |
|---|---|
| Dado pessoal | Armazena apenas `discord_user_id` e `author_discord_id` (identificadores pseudônimos da plataforma Discord) e conteúdo de perguntas técnicas; não coleta email, telefone, CPF, nome civil ou IP. |
| Acesso (papéis) | Credencial dedicada por ambiente via `DATABASE_URL` (`.env.development` vs `.env.production`); mensagens de erro de banco são encapsuladas em `InfrastructureError` sem expor URL ou credenciais em logs nem respostas no Discord. |
| Retenção | Histórico de publicações, respostas e placares semanais é retido continuamente para auditoria e consultas de ranking da comunidade; perguntas obsoletas são apenas desativadas (`is_active = false`), preservando FKs históricas. |
| Backup | Rotina planejada de dump lógico diário via `pg_dump` em arquivo comprimido fora do container, com retenção mínima de 30 dias; **último treino de restauração:** pendente da etapa de provisionamento de produção (será executado e documentado antes do go-live). |

## Perguntas em aberto

- Definir na preparação de deploy (infraestrutura da Kina) a janela exata do cron de `pg_dump` e o destino de armazenamento remoto dos backups.
- Avaliar após 12 meses de operação se haverá necessidade de arquivamento frio para `quiz_answers` com mais de 3 anos (desnecessário para o volume atual estimado abaixo de 250 mil linhas).
