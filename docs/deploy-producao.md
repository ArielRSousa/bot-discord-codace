# Guia de Publicação em Produção — bot-discord-codace

> Passo a passo operacional para preparar o ambiente, aplicar migrações do PostgreSQL, publicar slash commands e iniciar o bot em modo `production`.

---

## 1. Pré-requisitos

- **Runtime:** [Bun](https://bun.sh) instalado no servidor/host de destino.
- **Banco de dados:** PostgreSQL 19 acessível pela aplicação (instância gerenciada ou container via `docker-compose.yml` com imagem `postgres:19-alpine`).
- **Bot Discord configurado no Developer Portal:**
  - Bot convidado para a guild de produção com os escopos **`bot`** e **`applications.commands`**.
  - Permissões mínimas para publicar mensagens, embeds e interações nos canais configurados.
  - IDs (Snowflakes de 17 a 20 dígitos) coletados: `DISCORD_CLIENT_ID`, `GUILD_ID` e cargos administrativos (`ADMIN_ROLE_IDS`).

---

## 2. Configurar variáveis de ambiente (`production`)

O carregador `src/config/env.ts` lê `.env.production` automaticamente quando `APP_ENV=production` (ou `NODE_ENV=production`), mantendo precedência de variáveis já exportadas no sistema operacional.

> **Importante:** Nunca versione `.env.production` no Git (ele já é bloqueado pelo `.gitignore`).

Crie o `.env.production` na raiz do projeto a partir do template `.env.example`:

```bash
cp .env.example .env.production
```

Preencha os valores reais de produção:

| Variável | Obrigatória | Descrição |
|---|---|---|
| `APP_ENV` | Sim (padrão `development`) | Definir explicitamente como `production`. |
| `NODE_ENV` | Opcional | Definir como `production`. |
| `DISCORD_TOKEN` | Sim | Token privado do bot Discord de produção. |
| `DISCORD_CLIENT_ID` | Sim | Application ID / Client ID do bot (Snowflake). |
| `GUILD_ID` | Sim | ID do servidor Discord da comunidade (Snowflake). |
| `DATABASE_URL` | Sim | Connection string PostgreSQL (`postgresql://...` ou `postgres://...`). |
| `ADMIN_ROLE_IDS` | Sim | Lista de IDs de cargos autorizados a usar comandos administrativos, separados por vírgula (ex.: `123...,456...`). Permissão nativa `Administrator` **não** substitui esta lista. |
| `QUIZ_CHANNEL_ID` | Opcional | ID do canal padrão de publicação de quizzes (Snowflake). |
| `OPS_CHANNEL_ID` | Opcional | ID do canal operacional/alertas administrativos (Snowflake). |
| `LOG_LEVEL` | Opcional | `debug`, `info`, `warn` ou `error` (padrão em produção: `info`). |
| `OAUTH_SECRET` | Opcional (reservado) | Campo opcional mantido no `.env.example`; não exigido na inicialização atual. |

---

## 3. Instalar dependências e validar qualidade antes do deploy

Execute no diretório do projeto (em CI ou antes de subir a release):

```bash
bun install --frozen-lockfile
bun run db:generate
bun run typecheck
bun run lint
bun run contract:check
bun run test
```

Todos os comandos devem finalizar com código de saída `0`.

---

## 4. Preparar o PostgreSQL e aplicar migrações

Se o PostgreSQL rodar localmente via Docker Compose deste repositório:

```bash
docker compose up -d
docker compose ps
```

Aguarde o serviço `postgres` atingir o status `healthy` e aplique as migrações versionadas usando **`db:migrate:deploy`** (que executa `prisma migrate deploy` com `--env-file=.env.production`):

```bash
bun run db:migrate:deploy
```

> **Regra de produção:** Nunca execute `prisma migrate dev` contra o banco de produção. Utilize apenas `bun run db:migrate:deploy`.

---

## 5. Registrar os Slash Commands de produção

Em `production`, o startup do bot **não** sincroniza comandos automaticamente na guild. Execute o script explícito de deploy de comandos antes de iniciar (ou sempre que houver alteração em comandos):

```bash
APP_ENV=production bun run commands:deploy
```

Comportamento esperado:
- Os logs serão emitidos em **JSON de linha única** (`"level":"info"`).
- Apenas comandos com escopo `shared` (ex.: `quiz`) são publicados na `GUILD_ID`.
- Comandos exclusivos de desenvolvimento (`scope: 'dev-only'`, como `/dev-ping`) são automaticamente filtrados e removidos da guild caso existissem de um teste anterior.
- Nenhum `DISCORD_TOKEN` ou `DATABASE_URL` aparece nos logs.

---

## 6. Iniciar o bot em produção

Inicie a aplicação com o script oficial de produção (`APP_ENV=production NODE_ENV=production bun --no-env-file run src/index.ts`):

```bash
bun run start
```

Comportamento esperado nos logs (JSON estruturado em linha única):
1. `Inicializando bot Discord` com `"appEnv":"production"` e lista de comandos carregados sem comandos `dev-only`.
2. Conexão estabelecida com o PostgreSQL via Prisma (`connectDatabase`).
3. `Bot conectado ao Discord Gateway`.
4. `Sincronização automática de slash commands desativada em produção (use \`bun run commands:deploy\`)`.

Para encerramento gracioso (`SIGINT` ou `SIGTERM`), o processo desconecta o `discord.js` e o Prisma antes de finalizar.

---

## 7. Validação pós-deploy (Smoke Test em Produção)

No servidor Discord configurado em `GUILD_ID`:

1. Digite `/` no chat e confirme que **comandos `dev-only` (como `/dev-ping`) não aparecem**.
2. Com uma conta que possua ao menos um cargo listado em `ADMIN_ROLE_IDS`, execute **`/quiz ping`**:
   - Deve retornar uma resposta privada (`ephemeral`) contendo `Ambiente: production`, `Banco de dados: OK (<N>ms)` e `Uptime`.
3. Com uma conta **sem** cargo em `ADMIN_ROLE_IDS` (mesmo que possua permissão nativa `Administrator`), execute **`/quiz ping`**:
   - Deve recusar a execução com mensagem privada (`ephemeral`).

---

## 8. Diagnóstico rápido de problemas

| Sintoma | Causa provável | Ação |
|---|---|---|
| `EnvValidationError` ao iniciar ou rodar `commands:deploy` | Variável ausente/inválida no `.env.production` ou `APP_ENV` diferente de `production` | Confirme que `.env.production` existe na raiz e que todos os Snowflakes têm 17–20 dígitos. |
| `Error: P1001` no `db:migrate:deploy` ou `InfrastructureError` no startup | PostgreSQL inacessível ou credenciais incorretas em `DATABASE_URL` | Verifique `docker compose ps`, porta/host e `DATABASE_URL` em `.env.production`. |
| Erro `50001 Missing Access` no `commands:deploy` | Bot sem escopo `applications.commands` ou fora da `GUILD_ID` configurada | Gere novamente o link OAuth2 do bot com `bot` + `applications.commands` e valide `GUILD_ID`. |
| `/dev-ping` ainda aparece no servidor após ir para produção | `commands:deploy` não foi executado em modo produção | Execute `APP_ENV=production bun run commands:deploy`. |
