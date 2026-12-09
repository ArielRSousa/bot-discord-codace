<div align="center">

# Bot Discord · CODA.CE

**Aprendizado, participação e quizzes para a comunidade CODA.CE.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Bun](https://img.shields.io/badge/Runtime-Bun-000000?logo=bun&logoColor=white)](https://bun.sh/)
[![discord.js](https://img.shields.io/badge/discord.js-14-5865F2?logo=discord&logoColor=white)](https://discord.js.org/)
[![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io/)
[![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
![Status](https://img.shields.io/badge/Status-em_desenvolvimento-F2C94C)

[Começar](#começar) · [Comandos](#comandos-disponíveis) · [Desenvolvimento](#desenvolvimento) · [Documentação](#documentação)

</div>

## Sobre o projeto

Bot da comunidade CODA.CE, com foco inicial em quizzes para incentivar aprendizado e participação no Discord. A proposta do MVP inclui perguntas de múltipla escolha, publicação automática, registro de respostas e ranking semanal.

O repositório está na etapa de fundação técnica. Atualmente, oferece inicialização do bot, configuração validada, integração com PostgreSQL via Prisma, controle de acesso por cargos e comandos de diagnóstico. O fluxo de quizzes e o ranking ainda estão previstos no escopo.

## Recursos atuais

- Slash commands registrados por servidor e filtrados por ambiente.
- Diagnóstico de banco de dados, latência e tempo de atividade.
- Autorização administrativa por IDs de cargos configurados.
- Separação entre desenvolvimento e produção, com validação de variáveis via Zod.
- Logs estruturados com sanitização de credenciais e encerramento das conexões.
- Modelo de dados e migração inicial do módulo de quizzes.
- Testes automatizados e verificações de tipos, lint e contrato arquitetural.

## Começar

### Pré-requisitos

- Git e [Bun](https://bun.sh/) instalados.
- Uma instância PostgreSQL acessível; Docker com Compose é opcional para o banco local.
- Uma aplicação com bot no [Discord Developer Portal](https://discord.com/developers/applications).
- Acesso a um servidor Discord e aos IDs da aplicação, do servidor e dos cargos autorizados.

### 1. Clonar e instalar

```bash
git clone https://github.com/ArielRSousa/bot-discord-codace.git
cd bot-discord-codace
bun install --frozen-lockfile
cp .env.example .env.development
```

### 2. Configurar o ambiente

Edite `.env.development` com os dados do seu bot:

- `DISCORD_TOKEN`: token do bot.
- `DISCORD_CLIENT_ID`: ID da aplicação Discord.
- `GUILD_ID`: ID do servidor em que os comandos serão registrados.
- `DATABASE_URL`: URL de conexão PostgreSQL.
- `ADMIN_ROLE_IDS`: IDs dos cargos autorizados, separados por vírgula.
- `APP_ENV` e `NODE_ENV`: mantenha `development` para execução local.
- `QUIZ_CHANNEL_ID` e `OPS_CHANNEL_ID`: opcionais, reservados para os canais do módulo de quiz.
- `LOG_LEVEL`: opcional; aceita `debug`, `info`, `warn` ou `error`.

`OAUTH_SECRET` aparece no arquivo de exemplo, mas não é utilizado pela configuração atual do bot. Os IDs Discord devem conter de 17 a 20 dígitos. Substitua os valores de exemplo por IDs reais; os canais opcionais podem ficar vazios.

A aplicação carrega `.env.development` ou `.env.production` conforme o ambiente selecionado. Variáveis já definidas no sistema têm prioridade. Os scripts usam `--no-env-file` para centralizar esse carregamento em `src/config/env.ts`.

Mantenha tokens e credenciais nos arquivos locais de ambiente ou no gerenciador de segredos da hospedagem. Os arquivos `.env` reais estão ignorados pelo Git.

### 3. Preparar o banco

Use sua instância PostgreSQL ou inicie o serviço definido no Compose:

```bash
docker compose up -d postgres
```

O Compose usa a imagem definida em `docker-compose.yml`; confira sua disponibilidade no ambiente. Se utilizar outro servidor PostgreSQL, ajuste `DATABASE_URL`.

Com o banco disponível:

```bash
bun run db:generate
bun run db:migrate:dev
```

O script de migração de desenvolvimento lê `.env.development` explicitamente.

### 4. Conectar ao Discord

No Developer Portal, configure a instalação do bot no servidor com os escopos `bot` e `applications.commands`. Para os comandos atuais, o cliente utiliza apenas o intent `Guilds`.

```bash
bun run dev
```

Em desenvolvimento, os slash commands são sincronizados automaticamente no servidor configurado após o login. Para sincronizá-los manualmente:

```bash
APP_ENV=development bun run commands:deploy
```

## Comandos disponíveis

- **`/quiz ping`** — exibe ambiente, status do banco, latência e uptime. Exige ao menos um cargo listado em `ADMIN_ROLE_IDS`.
- **`/dev-ping`** — exibe diagnóstico do ambiente e ID do servidor. Disponível somente em desenvolvimento, sem restrição administrativa.

As respostas de diagnóstico são privadas para quem executou o comando. A permissão nativa `Administrator` não substitui os cargos definidos em `ADMIN_ROLE_IDS`.

## Desenvolvimento

Execute as verificações locais antes de propor alterações:

```bash
bun run typecheck
bun run lint
bun run contract:check
bun run test
bun run db:validate
```

`db:validate` valida o schema com a URL do sistema ou uma URL local padrão; não carrega `.env.development` por esse script.

### Estrutura

```text
src/
  commands/       # Slash commands, autorização e roteamento
  config/         # Ambiente e logs
  db/             # Cliente Prisma e ciclo de conexão
  domain/         # Portas e erros de domínio
  repositories/   # Acesso à persistência
  scripts/        # Registro de comandos no Discord
  services/       # Serviços da aplicação
  bootstrap.ts    # Composição das dependências
  index.ts        # Entrada da aplicação
prisma/           # Schema e migrações
tests/            # Testes automatizados
scripts/          # Verificação do contrato
docs/             # Escopo, modelo de dados e decisões técnicas
```

As fronteiras entre camadas são verificadas pelo ESLint. Consulte o [contrato arquitetural](CONTRACT.md) antes de adicionar módulos ou alterar a persistência.

## Produção

Crie `.env.production` com `APP_ENV=production`, `NODE_ENV=production` e credenciais próprias do ambiente. Com as dependências instaladas e o banco acessível:

```bash
bun run db:generate
bun run db:migrate:deploy
APP_ENV=production bun run commands:deploy
bun run start
```

Em produção, a sincronização dos comandos é manual e os comandos exclusivos de desenvolvimento ficam desabilitados. O serviço de hospedagem deve manter o processo ativo e gerenciar reinícios, segredos e backups do banco.

## Próximas entregas

- [ ] Cadastro e gerenciamento de perguntas.
- [ ] Configuração e publicação automática de quizzes.
- [ ] Respostas por componentes interativos do Discord.
- [ ] Pontuação individual e ranking semanal.
- [ ] Fechamento semanal com preservação do histórico.

As regras funcionais propostas e as decisões pendentes estão detalhadas no escopo do MVP.

## Documentação

- [Escopo e critérios de aceite](docs/escopo-bot-discord.md)
- [Stack e regras do MVP](docs/stack-e-regras-mvp.md)
- [Modelo de dados](docs/DADOS.md)
- [ADR 001 — Modelo de banco de dados](docs/adr/001-database-model.md)
- [Contrato técnico e arquitetural](CONTRACT.md)
- [Exemplo de configuração](.env.example)

Os scripts atuais utilizam Bun, embora o registro inicial de stack cite Node.js. Para executar esta versão, siga os comandos deste README e do `package.json`.

## Contribuir

Abra uma [issue](https://github.com/ArielRSousa/bot-discord-codace/issues) para relatar problemas ou discutir melhorias. Para contribuir com código, crie uma branch, respeite o contrato arquitetural, execute as verificações locais e envie um pull request com a descrição da mudança e da validação realizada.

## Licença

O repositório ainda não possui um arquivo de licença. As condições de uso e redistribuição precisam ser definidas pelos responsáveis pelo projeto.
