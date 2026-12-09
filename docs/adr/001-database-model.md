# ADR-001: Modelagem de Dados PostgreSQL e Prisma ORM

- **Status:** Aceito
- **Data:** 2026-12-09
- **Contexto:** Phase 1 — Fundação, Ambiente e Autorização (`FOUND-05`, `FOUND-01`)

## Contexto

O bot Discord da comunidade `coda-ce` precisa persistir configurações de guilda, banco de perguntas com alternativas, controle de ciclos sem repetição, publicações diárias/periódicas com prazo de resposta, respostas individuais dos membros, períodos semanais de pontuação e registro idempotente de janelas perdidas.

Além dos requisitos funcionais das próximas fases, a operação exige:
- garantia estrita no banco de dados contra respostas duplicadas em cliques concorrentes de botões no Discord;
- integridade histórica caso administradores editem ou desativem perguntas após uma publicação;
- isolamento rigoroso de acesso a banco para impedir vazamento de `DATABASE_URL` e manter camadas testáveis via Gate Zero.

## Decisões

### 1. PostgreSQL 19 (`postgres:19-alpine`) + Prisma ORM (`@prisma/client`)

- Adotamos **PostgreSQL 19** como SGBD relacional único do MVP, utilizando a imagem oficial `postgres:19-alpine` (ciclo oficial de suporte de 5 anos até novembro de 2031) e montando o volume persistente em `/var/lib/postgresql` (padrão obrigatório nas imagens Docker PostgreSQL 18+).
- Adotamos **Prisma ORM** com `prisma/schema.prisma` declarativo e migrações SQL versionadas em `prisma/migrations/`, complementadas por constraints `CHECK` diretamente no PostgreSQL.
- Todos os instantes temporais utilizam `@db.Timestamptz(3)` (`TIMESTAMPTZ(3)` no PostgreSQL).

**Alternativas descartadas:**
- *SQLite / LibSQL:* descartado por limitações de concorrência em escrita, ausência de tipos ricos nativos (`timestamptz`, `jsonb`, `int[]`) e menor aderência ao ambiente de produção planejado em PostgreSQL.
- *Drivers SQL puros sem schema declarativo:* descartados por perderem tipagem estática gerada para repositórios e rastreabilidade padronizada de migrações.

### 2. `Question.id` inteiro autoincremental vs UUID

- `Question.id` (e os demais IDs surrogate internos) usa inteiro autoincremental (`Int @id @default(autoincrement())`).
- Isso torna os comandos administrativos no Discord (`/quiz editar <id>`, `/quiz desativar <id>`, `/quiz listar`) curtos, legíveis e fáceis de digitar por moderadores sem copiar UUIDs de 36 caracteres.

**Alternativas descartadas:**
- *UUID v4/v7 como PK de `questions`:* descartado pela baixa usabilidade em slash commands administrativos digitados por humanos.

### 3. Snapshot imutável em `QuizPublication` vs versionamento de `Question`

- No instante em que uma pergunta é publicada, `quiz_publications` grava uma cópia imutável dos dados exibidos e avaliados (`snapshot_prompt`, `snapshot_options_json`, `snapshot_correct_option_index`, `snapshot_explanation`, `snapshot_points`).
- Edições futuras em `questions` ou `question_options` afetam apenas publicações futuras, mantendo 100% consistente a correção de perguntas já abertas ou encerradas.

**Alternativas descartadas:**
- *Tabela completa de revisões (`question_versions`) para cada edição:* descartada para o MVP por aumentar complexidade de CRUD administrativo sem ganho proporcional frente ao snapshot direto na publicação.

### 4. Constraint única `(publication_id, discord_user_id)` em `QuizAnswer`

- A unicidade de resposta por membro e publicação é garantida diretamente no PostgreSQL por `UNIQUE (publication_id, discord_user_id)`.
- Mesmo sob cliques simultâneos ou retentativas de webhook/gateway do Discord, apenas a primeira inserção é confirmada e qualquer tentativa concorrente recebe violação de unicidade tratada de forma determinística na camada de aplicação.

**Alternativas descartadas:**
- *Verificação apenas em memória ou `SELECT` prévio antes de `INSERT`:* descartada por ser vulnerável a condições de corrida (*TOCTOU*) entre requisições concorrentes.

### 5. Idempotência de agenda e fechamento semanal (`MissedScheduleLog` e `WeeklyPeriod`)

- `quiz_publications.scheduled_for` e `missed_schedule_logs.scheduled_for` possuem índice único para impedir publicações duplicadas ou alertas repetidos para a mesma janela agendada após reinícios do processo.
- `weekly_periods.week_start` e `(weekly_period_id, discord_user_id)` em `weekly_scores` garantem fechamento e contabilização consistentes da semana.

### 6. Isolamento de camada e encapsulamento de erros

- Apenas `src/db/` e `src/repositories/` importam `@prisma/client`, regra aplicada por máquina via `eslint-plugin-import-x` e `CONTRACT.md`.
- Exceções disparadas pelo driver PostgreSQL/Prisma no `HealthRepository` (e futuros repositórios) são convertidas em `InfrastructureError` (`src/domain/errors.ts`) sem jamais propagar `DATABASE_URL`, usuário ou senha.

## Consequências

- **Positivas:** integridade transacional garantida no próprio banco desde a Phase 1; documentação de dados e ADR alinhados ao Gate Zero M; zero acoplamento de regras de negócio ou handlers Discord com `@prisma/client`.
- **Negativas / Trade-offs:** constraints `CHECK` não são expressas nativamente na DSL do Prisma 6 e exigem inclusão explícita no arquivo `migration.sql` e revisão cuidadosa a cada nova migração.
