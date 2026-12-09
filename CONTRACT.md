# Contrato Arquitetural — Bot Discord coda-ce

Este documento define as invariantes arquiteturais verificáveis por máquina (Gate Zero) do projeto `bot-discord-codace`.

## Required Architecture

1. **Camadas isoladas com composição explícita:**
   - `src/domain/` contém entidades, tipos de domínio e erros tipados (`AppError`, `UnauthorizedError`, `ValidationError`, `NotFoundError`, `InfrastructureError`), sem dependências de infraestrutura (`discord.js`, `@prisma/client`, `src/config`, `src/db`, `src/repositories`, `src/services`, `src/commands`).
   - `src/config/` contém apenas carregamento/validação de ambiente (`env.ts` com Zod) e logger estruturado com redação (`logger.ts`), isolado de `domain`, `db`, `repositories`, `services` e `commands`.
   - `src/db/` gerencia conexão e healthcheck do Prisma/PostgreSQL.
   - `src/repositories/` é o único ponto autorizado a importar `@prisma/client` para persistência.
   - `src/services/` contém regras de negócio puras e recebe repositórios via injeção no construtor, sem importar `discord.js`, `@prisma/client`, `src/repositories` ou `src/db`.
   - `src/commands/` contém handlers finos do Discord (validação de entrada -> guard de autorização -> chamada de service -> resposta `ephemeral` quando aplicável), sem importar `@prisma/client`, `src/repositories` ou `src/db`.
   - `src/bootstrap.ts` atua como composition root conectando config, db, repositories, services e handlers.

2. **Autorização Administrativa Estrita (`ADMIN_ROLE_IDS`):**
   - Ações e comandos administrativos exigem que o usuário possua pelo menos um cargo presente em `ADMIN_ROLE_IDS`.
   - Permissão nativa `Administrator` do Discord por si só não concede acesso administrativo.

3. **Separação Estrita de Ambientes (`development` vs `production`):**
   - Variáveis são carregadas exclusivamente por `src/config/env.ts` a partir de `.env.development` ou `.env.production` (executando Bun com `--no-env-file` para evitar pré-carregamento implícito), sempre preservando precedência de variáveis já definidas no sistema operacional.
   - Comandos exclusivos de desenvolvimento/debug são carregados, registrados e roteados somente quando `APP_ENV !== 'production'`.

4. **Modelagem de Dados Antes da Primeira Migração:**
   - Qualquer existência de `prisma/schema.prisma` ou `prisma/migrations/` exige `docs/DADOS.md` com diagrama `erDiagram` completo (sem marcadores de template inacabados) e pelo menos um ADR em `docs/adr/`.

## Forbidden Anti-patterns

- Uso de `any` sem justificativa (`@typescript-eslint/no-explicit-any: error`).
- Segredos, tokens Discord (`DISCORD_TOKEN`) ou URLs `postgres(ql)://` com credenciais hardcoded no código-fonte ou versionados em arquivos `.env*` reais.
- Bypass de fronteiras entre camadas (`commands` -> `repositories`/`@prisma/client`, `services` -> `@prisma/client`/`discord.js`, `domain` -> infra).
- Vazamento de tokens ou credenciais em mensagens de erro de inicialização (Zod) ou em logs estruturados.

## validation

```yaml
version: 1
required_files:
  - package.json
  - tsconfig.json
  - eslint.config.mjs
  - .gitignore
  - .env.example
  - CONTRACT.md
  - src/config/env.ts
  - src/config/logger.ts
  - src/domain/errors.ts
checks:
  non_vacuous_typescript_sources:
    globs:
      - src/**/*.ts
      - tests/**/*.ts
      - scripts/**/*.ts
    min_files: 1
  eslint_boundaries:
    command: eslint src tests scripts
    forbids:
      - "@typescript-eslint/no-explicit-any"
      - "import-x/no-restricted-paths"
      - "no-restricted-imports"
  data_model_before_migration:
    trigger_if_exists:
      - prisma/schema.prisma
      - prisma/migrations
    requires_doc: docs/DADOS.md
    requires_pattern: "erDiagram"
    requires_adr_dir: docs/adr
  gitignore_env_isolation:
    file: .gitignore
    must_contain:
      - ".env"
      - ".env.*"
      - "!.env.example"
  no_hardcoded_secrets:
    scan_dirs:
      - src
      - scripts
    forbid_patterns:
      - discord_bot_token_literal
      - hardcoded_postgres_credentials
```
