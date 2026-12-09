# Stack técnica e regras do MVP — Bot Discord

Data do registro: 02/12/2026.
Referência: [Escopo do bot Discord](https://hub.kinatech.com.br/dashboard/projects/cmx51xqsa01s4ny327ph20a1v/docs/cmx58e86u05c0ny32bp2a8b3y).
Tarefa: 01 — Definir stack e regras finais do MVP.

## Decisões técnicas aprovadas

Confirmadas pelo responsável pelo projeto nesta conversa:

- Linguagem: TypeScript.
- Ambiente de execução: Node.js.
- Biblioteca de integração com o Discord: discord.js.
- Banco de dados: PostgreSQL.
- Hospedagem: servidor da Kina.

As versões, a ferramenta de acesso ao banco e os detalhes de implantação serão definidos durante o planejamento técnico.

## Hospedagem — aprovada

O bot será hospedado no servidor da Kina.

Durante o planejamento da implantação, detalhar a execução contínua do bot, a conexão ao Discord, a persistência no PostgreSQL e a recuperação após reinícios. Registrar também onde ficarão os segredos e como serão feitos os backups.

## Regras funcionais — propostas para validação

As opções abaixo vêm do escopo inicial e ainda não foram aprovadas como regras finais:

- Perguntas de múltipla escolha, com uma única alternativa correta.
- Respostas por botões ou componentes interativos.
- Uma pergunta por publicação, em ordem de cadastro entre as perguntas ativas ainda não usadas no ciclo.
- Ao esgotar o banco, avisar a administração e aguardar novas perguntas ou autorização para reiniciar o ciclo.
- Uma resposta definitiva por membro e publicação, com confirmação privada.
- Gabarito divulgado após o encerramento.
- Dez pontos por acerto; zero por erro ou ausência; sem penalidade ou bônus por velocidade.
- Semana de segunda-feira às 00h até a segunda-feira seguinte às 00h.
- Fuso inicial: America/Sao_Paulo.
- Empates com posição compartilhada.
- Histórico semanal preservado, com nova semana iniciando em zero.
- Em caso de indisponibilidade no horário agendado, registrar a ocorrência perdida e seguir a próxima, sem acumular publicações atrasadas.

## Definições ainda necessárias

- Prazo padrão para responder.
- Confirmação ou ajuste das propostas funcionais acima.
- Cargos autorizados a administrar o quiz.
- Canal de publicação dos quizzes.
- Canal de avisos operacionais e destino do resultado semanal.
- Frequência, dias e horário inicial de publicação.
- Detalhes de implantação no servidor da Kina, armazenamento de segredos e backups.

## Acompanhamento da tarefa

- [x] Registrar linguagem, ambiente, biblioteca e banco.
- [x] Definir hospedagem: servidor da Kina.
- [ ] Aprovar formato, seleção, reutilização e quantidade de perguntas.
- [ ] Definir prazo, pontos, empates, início da semana e fuso.
- [ ] Definir cargos e canais.
- [x] Documentar decisões técnicas aprovadas e manter pendências explícitas.

A tarefa permanece em progresso até que as demais decisões sejam registradas.
