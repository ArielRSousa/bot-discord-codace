# Bot Discord — Comunidade coda-ce

## Visão do projeto

Criar um bot Discord para a comunidade coda-ce, começando por um sistema de quizzes que incentive aprendizado, participação e uma competição semanal entre os membros.

O bot deve permitir que administradores cadastrem perguntas e configurem a publicação automática. Os membros poderão responder aos quizzes e acompanhar suas pontuações e o ranking da semana.

Este documento descreve o escopo inicial do produto. As regras identificadas como propostas são sugestões para fechar o comportamento do MVP e ainda podem ser ajustadas.

## 1. Escopo inicial — MVP

- Cadastro e gerenciamento de perguntas de quiz por administradores.
- Configuração da publicação automática, incluindo frequência, dias e horário.
- Publicação dos quizzes em um canal configurado do servidor.
- Participação dos membros pelo Discord.
- Registro de respostas e cálculo de pontos.
- Consulta da pontuação individual e do ranking semanal.
- Encerramento automático da semana e início de um novo ranking com pontuação zerada.

O quiz é a primeira funcionalidade do bot. Novos módulos poderão ser definidos depois, sem fazer parte desta primeira entrega.

## 2. Perfis e permissões

### Administrador

Somente usuários com permissão de administrador do servidor ou com um cargo administrativo autorizado poderão:

- Adicionar, visualizar, editar e desativar perguntas.
- Definir a resposta correta de cada pergunta.
- Configurar o canal de publicação.
- Ativar, pausar e retomar a publicação automática.
- Escolher a frequência, os dias, o horário e o fuso horário.
- Configurar o prazo para responder e as regras de pontuação.
- Consultar as configurações e a próxima publicação prevista.

A autorização deve ser conferida em cada ação administrativa. Membros comuns não podem alterar perguntas, gabaritos, agendamentos ou pontuações.

Proposta: a configuração inicial é feita por alguém com permissão de administrador do Discord, que poderá indicar cargos autorizados para gerenciar o quiz.

### Membro

Os membros poderão:

- Responder aos quizzes abertos.
- Receber confirmação do registro da resposta.
- Consultar seus pontos na semana atual.
- Consultar o ranking semanal e sua posição.

## 3. Cadastro de perguntas

Proposta para o MVP: perguntas de múltipla escolha, com uma única alternativa correta.

Cada pergunta deve conter:

- Identificador.
- Enunciado.
- Alternativas de resposta.
- Alternativa correta.
- Explicação da resposta, opcional.
- Status ativo ou inativo.
- Autor e datas de criação e atualização.

O cadastro deve impedir perguntas sem enunciado, com alternativas vazias ou sem uma resposta correta válida.

Alterações em uma pergunta do banco valem para publicações futuras. Uma publicação já realizada deve preservar o enunciado, as alternativas, o gabarito e a regra de pontos usados naquele momento.

## 4. Configuração e publicação automática

O administrador deve poder definir:

- Canal em que o quiz será publicado.
- Publicação automática ativada ou pausada.
- Frequência diária ou em dias específicos da semana.
- Horário da publicação.
- Fuso horário do servidor.
- Prazo para responder.
- Forma de seleção das perguntas.

Proposta inicial: uma pergunta por publicação, selecionada na ordem de cadastro entre as perguntas ativas ainda não utilizadas no ciclo. Ao esgotar as perguntas, o bot avisa a administração e aguarda novas perguntas ou a autorização para iniciar outro ciclo.

O bot deve apresentar um resumo da configuração e informar quando ocorrerá a próxima publicação.

### Fluxo de publicação

1. O administrador cadastra as perguntas.
2. Configura canal, frequência, horário, fuso e prazo de resposta.
3. Ativa a automação.
4. No horário previsto, o bot seleciona e publica uma pergunta.
5. Os membros respondem durante o prazo disponível.
6. O bot encerra a participação e apresenta o gabarito e a explicação, quando houver.
7. Os pontos válidos ficam disponíveis na pontuação e no ranking semanal.

A mensagem deve deixar claros o enunciado, as alternativas e o horário de encerramento.

## 5. Respostas dos membros

Propostas de regras para o MVP:

- A resposta será enviada por botões ou outro componente interativo no Discord.
- Cada membro poderá responder uma única vez por publicação.
- A primeira resposta confirmada será definitiva.
- Respostas após o encerramento serão recusadas.
- A confirmação será privada para o membro.
- O gabarito será divulgado apenas após o prazo, para reduzir o compartilhamento antecipado das respostas.
- Todos os participantes que acertarem receberão os mesmos pontos; não haverá bônus por velocidade.

O processamento deve impedir que cliques repetidos ou simultâneos gerem mais de uma resposta ou pontuação.

## 6. Pontuação

Requisito: as respostas devem gerar uma pontuação usada no ranking semanal.

Proposta inicial:

- Resposta correta: 10 pontos.
- Resposta incorreta: 0 pontos.
- Não responder: 0 pontos.
- Sem perda de pontos por erro.
- O valor por acerto poderá ser configurado pelo administrador e valerá para publicações futuras.

Os pontos devem ser registrados uma única vez por membro e publicação. A pontuação semanal será a soma dos pontos válidos das publicações daquela semana.

## 7. Ranking semanal e reset

### Comportamento obrigatório

- O ranking deve mostrar os membros ordenados pela pontuação da semana atual.
- Os membros devem poder consultar seus próprios pontos.
- Ao encerrar a semana, o ranking deve reiniciar com pontuação zerada.
- O reset deve acontecer automaticamente.

### Regras propostas

- Semana de segunda-feira às 00h até a segunda-feira seguinte às 00h, no fuso configurado.
- Fuso inicial sugerido: America/Sao_Paulo.
- O ranking exibe posição, membro e total de pontos.
- Membros com a mesma pontuação compartilham a mesma posição.
- A consulta mostra os primeiros colocados e a posição de quem fez a consulta.
- O resultado final da semana é publicado no canal configurado.
- O histórico da semana encerrada é preservado; o reset inicia uma nova semana sem apagar os registros anteriores.

A semana de uma participação será determinada pela data de publicação do quiz. Para evitar respostas que alterem um ranking já encerrado, o prazo de um quiz deve terminar até o fechamento da sua semana. Se necessário, o bot reduz o prazo e informa o encerramento efetivo na mensagem.

O fechamento semanal deve ocorrer uma única vez, mesmo que o bot reinicie ou tente executar a rotina novamente.

## 8. Interações sugeridas

Os nomes abaixo são propostas de comandos, sujeitos à definição durante a implementação.

### Administração

- `/quiz adicionar`: cadastrar uma pergunta.
- `/quiz listar`: consultar o banco de perguntas.
- `/quiz editar`: alterar uma pergunta para usos futuros.
- `/quiz desativar`: retirar uma pergunta das próximas publicações.
- `/quiz configurar`: definir canal, agenda, prazo e pontuação.
- `/quiz status`: consultar a configuração e a próxima publicação.
- `/quiz pausar`: interromper novas publicações automáticas.
- `/quiz ativar`: ativar ou retomar a automação.

### Membros

- Responder pelos componentes da mensagem do quiz.
- `/quiz pontos`: consultar a pontuação individual da semana.
- `/quiz ranking`: consultar o ranking semanal.

## 9. Confiabilidade e situações especiais

- Configurações, perguntas, publicações, respostas e pontuações devem persistir após reinícios.
- Uma execução repetida do agendamento não pode publicar o mesmo quiz duas vezes.
- Se não houver perguntas disponíveis, o bot deve avisar a administração e não publicar uma mensagem vazia.
- Se faltar acesso ao canal ou permissão para enviar mensagens, o bot deve registrar a falha e sinalizá-la por um meio administrativo disponível.
- Proposta: se o bot estiver fora do ar no horário agendado, registrar a publicação perdida e seguir a próxima ocorrência, sem disparar vários quizzes atrasados.
- Se reiniciar durante um quiz aberto, deve recuperar o prazo original e as respostas já registradas.
- Mudanças de agenda valem para ocorrências futuras e não devem duplicar publicações existentes.
- Mudanças no fuso devem preservar os períodos semanais já abertos; a nova regra passa a valer no próximo ciclo.
- O token do bot deve permanecer protegido e nunca aparecer em mensagens ou logs.

## 10. Critérios de aceite

- [ ] Um administrador consegue cadastrar uma pergunta válida.
- [ ] Um membro comum não consegue executar ações administrativas.
- [ ] O administrador consegue configurar publicação diária ou por dias da semana, horário, canal e fuso.
- [ ] A automação pode ser pausada e retomada.
- [ ] O quiz é publicado uma única vez no horário configurado.
- [ ] O membro consegue responder dentro do prazo e recebe confirmação.
- [ ] Uma segunda resposta do mesmo membro não altera nem duplica os pontos.
- [ ] Respostas fora do prazo são recusadas.
- [ ] Acertos geram a pontuação definida para aquela publicação.
- [ ] O membro consegue consultar seus pontos e o ranking semanal.
- [ ] Empates seguem a regra estabelecida.
- [ ] O ranking reinicia automaticamente a cada semana.
- [ ] O resultado da semana encerrada é preservado.
- [ ] Reiniciar o bot não perde configurações, respostas ou pontuação.
- [ ] Falhas de publicação e ausência de perguntas são tratadas.

## 11. Fora do escopo inicial

- Painel web de administração.
- Geração automática de perguntas por IA.
- Prêmios, pagamentos ou recompensas automáticas.
- Ranking mensal ou geral.
- Perguntas discursivas com correção manual ou por IA.
- Outros módulos de comunidade ainda não especificados.

## 12. Decisões pendentes

Os requisitos centrais estão definidos. Antes da implementação, validar as propostas de:

- Múltipla escolha e interação por botões.
- Uma pergunta por publicação e seleção por ordem de cadastro.
- Reutilização do banco após esgotar as perguntas.
- Prazo padrão para responder.
- Dez pontos por acerto, sem penalidade ou bônus de velocidade.
- Início da semana na segunda-feira às 00h.
- Empates com posição compartilhada e preservação do histórico.
- Cargos administrativos autorizados e canal para avisos operacionais.

A linguagem, a biblioteca de Discord, o banco de dados e a hospedagem serão definidos na etapa técnica.
