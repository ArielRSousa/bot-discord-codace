# Revisão e Aprovação de Produto (PO) — Fase 2: Banco de Perguntas e Configuração do Quiz

**Projeto:** Bot Discord — Comunidade **coda-ce**  
**Data:** 2026-12-10  
**Status:** Aguardando revisão / aprovação do PO antes do planejamento técnico da Fase 2  
**Referências base:** [Escopo do Bot Discord](escopo-bot-discord.md) | [Stack e Regras do MVP](stack-e-regras-mvp.md) | [Guia de Deploy em Produção](deploy-producao.md)

---

## Objetivo deste Documento

Consolidar, em linguagem de produto e operação, as decisões funcionais propostas para a **Fase 2 (Banco de Perguntas e Configuração do Quiz)** para validação do Product Owner (PO) antes do início do planejamento técnico e da implementação.

### O que já está entregue e travado da Fase 1 (contexto)
- Separação entre ambiente de testes (`development`) e produção (`production`).
- Controle de acesso administrativo estrito por cargos autorizados (`ADMIN_ROLE_IDS`): apenas membros com cargo configurado executam comandos administrativos; permissão nativa `Administrator` do Discord por si só não libera acesso.
- Banco de dados PostgreSQL modelado com histórico preservado (edições futuras não alteram resultados de quizzes já publicados).
- Todas as mensagens de gerenciamento e recusas de permissão para administradores respondem em modo privado (`ephemeral`, visível só para quem executou).

---

## Resumo das Decisões para Validação

| # | Tema | Decisão Proposta | Status PO |
|---|---|---|---|
| 1 | Cadastro e edição de perguntas | Formulário modal no Discord (pré-preenchido na edição) | `[ ] Aprovado` / `[ ] Ajustar` |
| 2 | Quantidade e texto das alternativas | 2 a 5 alternativas por pergunta, texto literal preservado | `[ ] Aprovado` / `[ ] Ajustar` |
| 3 | Gabarito e exibição nos botões | Gabarito por letra (`A`–`E`); texto das opções no corpo da mensagem e botões curtos `A`–`E` | `[ ] Aprovado` / `[ ] Ajustar` |
| 4 | Listagem e desativação/reativação | Listagem privada (`ephemeral`) paginada com status e ciclo; desativar/reativar sem apagar histórico | `[ ] Aprovado` / `[ ] Ajustar` |
| 5 | Configuração de agenda e regras | Atualização parcial via `/quiz configurar`, prazo flexível (`24h`, `30m`), dias em siglas PT-BR (`seg,qua,sex`) | `[ ] Aprovado` / `[ ] Ajustar` |
| 6 | Canal operacional obrigatório | `OPS_CHANNEL_ID` obrigatório e validado na inicialização (bot não inicia sem ele) | `[ ] Aprovado` / `[ ] Ajustar` |
| 7 | Ativação da automação | `/quiz ativar` exige configuração completa e pelo menos 1 pergunta elegível no ciclo | `[ ] Aprovado` / `[ ] Ajustar` |
| 8 | Ciclo e esgotamento do banco | Retomada automática se entrar pergunta inédita; reinício total por `/quiz novo-ciclo` ou botão no alerta | `[ ] Aprovado` / `[ ] Ajustar` |

---

## Detalhamento das Decisões

### 1. Cadastro e Edição de Perguntas (`/quiz adicionar`, `/quiz editar`)

- **Fluxo por Modal (Formulário no Discord):**
  - Ao executar `/quiz adicionar`, o bot abre um formulário popup (Modal) com campos multilinha para:
    1. **Enunciado** da pergunta;
    2. **Alternativas** (uma por linha);
    3. **Alternativa correta**;
    4. **Explicação** (opcional, divulgada somente após o encerramento do quiz).
  - Ao executar `/quiz editar id:<número>`, o formulário abre **já pré-preenchido** com os dados atuais da pergunta, evitando que o administrador precise redigitar tudo para corrigir um detalhe.
- **Quantidade e Formato das Alternativas:**
  - São aceitas **de 2 a 5 alternativas** por pergunta (uma por linha no campo de alternativas). Isso permite tanto perguntas simples (ex.: 2 opções tipo Verdadeiro/Falso) quanto múltipla escolha clássica (4 ou 5 opções), cabendo em uma única fileira de botões no Discord.
  - O texto digitado em cada alternativa é mantido **literalmente** (sem remoção automática de textos), rejeitando apenas perguntas sem enunciado ou com linhas vazias que invalidem o conjunto.
- **Indicação do Gabarito:**
  - A alternativa correta deve ser informada **exclusivamente pela letra (`A` até `E`)**, validada contra a quantidade de alternativas cadastradas (ex.: se houver 3 alternativas, só aceita `A`, `B` ou `C`).
- **Exibição na Publicação (impacto na Fase 3):**
  - Na mensagem publicada aos membros, o enunciado e o texto completo de cada alternativa (`A`, `B`, `C`...) aparecem no corpo/embed da mensagem, enquanto os botões interativos exibem rótulos curtos (`A`, `B`, `C`, `D`, `E`).
  - **Motivo:** a API do Discord limita o texto dentro de um botão a 80 caracteres; mantendo os botões curtos, o administrador pode cadastrar alternativas longas ou com trechos de código (ex.: 200–300 caracteres).
- **Preservação Histórica:**
  - Qualquer alteração via `/quiz editar` vale **exclusivamente para publicações futuras**. Quizzes já publicados (ou já encerrados) mantêm o enunciado, alternativas, gabarito e pontuação originais da época da publicação.

---

### 2. Listagem, Desativação e Reativação (`/quiz listar`, `/quiz desativar`)

*(Itens desenhados para seguir o padrão de ergonomia do MVP; abertos a ajuste caso o PO prefira outro formato.)*

- **`/quiz listar`:**
  - Exibido de forma privada (`ephemeral`) para não expor o banco de perguntas no canal público.
  - Mostra identificador (`ID`), trecho do enunciado, status (`Ativa` / `Inativa`) e situação no ciclo atual (`Disponível` / `Já usada no ciclo`), com filtros e paginação, além de permitir consultar os detalhes completos de um `ID` específico.
- **Desativação e Reativação (`/quiz desativar` / reativação):**
  - Permite retirar uma pergunta das próximas publicações ou colocá-la novamente em circulação sem excluir registros históricos de publicações ou respostas passadas.

---

### 3. Configuração da Agenda, Canais e Regras (`/quiz configurar`, `/quiz ativar`, `/quiz pausar`, `/quiz status`)

- **Atualização Parcial via Comando (`/quiz configurar`):**
  - Todas as opções do comando podem ser ajustadas individualmente sem precisar preencher tudo de novo a cada mudança.
  - Quando não existir configuração salva no banco ainda:
    - Aproveita `QUIZ_CHANNEL_ID` (se informado no ambiente) e `OPS_CHANNEL_ID` (obrigatório no ambiente);
    - Aplica os padrões aprovados do MVP: **prazo de `24h`**, **`10` pontos por acerto** e fuso **`America/Sao_Paulo`**.
- **Formato de Prazo de Resposta:**
  - Informado em **texto com unidade**, por exemplo: `"24h"`, `"12h"`, `"30m"`.
  - **Motivo:** mantém ergonomia natural em produção (`24h`) e facilita configurar prazos curtos durante testes no servidor de desenvolvimento (`5m`, `30m`).
- **Formato de Dias da Semana:**
  - Quando a frequência for por dias específicos (em vez de diária), o administrador informa **siglas em português separadas por vírgula**, por exemplo: `"seg,qua,sex"` (aceitando `dom`, `seg`, `ter`, `qua`, `qui`, `sex`, `sab`, independentemente de maiúsculas ou acentos).
- **Pré-requisitos para Ativar a Automação (`/quiz ativar`):**
  - O bot só permite ativar a publicação automática se:
    1. A configuração estiver completa e válida (canal de publicação acessível, canal operacional válido, horário definido e dias válidos caso seja por dias da semana); e
    2. Houver **pelo menos 1 pergunta ativa disponível** no ciclo atual.
- **Consulta e Pausa (`/quiz status`, `/quiz pausar`):**
  - `/quiz status` apresenta em mensagem privada o resumo completo das configurações atuais, situação do ciclo, estado da automação (`Ativa` / `Pausada`) e a data/hora prevista da próxima publicação.
  - `/quiz pausar` interrompe novas publicações automáticas sem apagar perguntas, configurações ou rankings em andamento.

---

### 4. Canal Operacional Estritamente Obrigatório (`OPS_CHANNEL_ID`)

- **Regra Restritiva de Inicialização:**
  - O canal de avisos operacionais (`OPS_CHANNEL_ID`) passa a ser **obrigatório desde a inicialização do bot** (não é mais opcional).
  - Na validação inicial de ambiente, se `OPS_CHANNEL_ID` estiver ausente ou inválido, **o bot não inicia**.
  - Ao conectar ao servidor Discord, o bot também valida se o canal `OPS_CHANNEL_ID` realmente existe no servidor configurado e se possui permissão para enviar mensagens nele; em caso negativo, **a inicialização é abortada**.
  - O canal de publicação de quizzes (`QUIZ_CHANNEL_ID`) permanece opcional na variável de ambiente, podendo ser definido inicialmente no `.env` ou posteriormente via `/quiz configurar` (sendo exigido apenas para ativar a automação).
- **Impacto Documental:**
  - O guia [deploy-producao.md](deploy-producao.md) e o arquivo `.env.example` serão atualizados na implementação da Fase 2 para refletir `OPS_CHANNEL_ID` como variável obrigatória.

---

### 5. Ciclo de Perguntas e Esgotamento do Banco

- **Ordem de Seleção:**
  - Uma pergunta ativa por publicação, seguindo a ordem de cadastro (`ID` crescente) entre as perguntas ainda não utilizadas no ciclo atual.
- **Quando Todas as Perguntas Ativas do Ciclo Forem Usadas:**
  - O bot marca o ciclo como esgotado, **não publica pergunta vazia nem repetida**, e envia um **alerta no canal operacional (`OPS_CHANNEL_ID`)** informando a administração.
- **Retomada vs Reinício Explícito:**
  - **Se novas perguntas entrarem antes do reinício:** caso o administrador cadastre uma nova pergunta (`/quiz adicionar`) ou reative uma pergunta ainda não utilizada no ciclo atual, o ciclo atual é **retomado automaticamente** para aproveitar as perguntas inéditas antes de reiniciar.
  - **Autorização explícita para iniciar um novo ciclo:** o administrador pode iniciar o próximo ciclo (tornando todas as perguntas ativas elegíveis novamente) de duas formas equivalentes:
    1. Executando o comando administrativo **`/quiz novo-ciclo`**; ou
    2. Clicando no **botão de autorização** presente na própria mensagem de alerta enviada no canal operacional (`OPS_CHANNEL_ID`).
  - Ambas as ações validam se quem executou possui um cargo listado em `ADMIN_ROLE_IDS`.

---

## Pontos para Feedback / Ajustes do PO

Caso deseje alterar qualquer regra acima antes do início do desenvolvimento da Fase 2, registre os ajustes abaixo:

- **Ajustes solicitados:**
  - *(Preencher caso haja alteração em formato de comando, quantidade de alternativas, regra do canal operacional, comportamento de ciclo ou listagem)*
- **Aprovação:**
  - `[ ]` Aprovado para seguir para o planejamento técnico e execução da Fase 2
  - `[ ]` Aprovado com os ajustes listados acima
  - `[ ]` Revisar em alinhamento antes de planejar
