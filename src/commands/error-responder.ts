import { MessageFlags } from 'discord.js';
import { sanitizeError } from '../config/logger';
import { NotFoundError, UnauthorizedError, ValidationError } from '../domain/errors';
import type { LoggerPort } from '../domain/ports';
import type { ErrorRespondableInteraction } from './types';

export type { ErrorRespondableInteraction };

const DEFAULT_UNAUTHORIZED_MESSAGE =
  'Acesso negado. Este comando é restrito aos cargos administrativos configurados.';

const DEFAULT_INTERNAL_ERROR_MESSAGE =
  'Ocorreu um erro interno ao processar este comando. Tente novamente em instantes.';

export async function sendEphemeralResponse(
  interaction: ErrorRespondableInteraction,
  content: string,
): Promise<void> {
  if (interaction.replied) {
    await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
    return;
  }

  if (interaction.deferred) {
    await interaction.editReply({ content });
    return;
  }

  await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

export async function respondWithInteractionError(
  interaction: ErrorRespondableInteraction,
  error: unknown,
  logger: LoggerPort,
): Promise<void> {
  const sanitized = sanitizeError(error);
  const metadata: Record<string, unknown> = {
    commandName: interaction.commandName,
    guildId: interaction.guildId ?? undefined,
    userId: interaction.user?.id,
    error: sanitized,
  };

  let userMessage = DEFAULT_INTERNAL_ERROR_MESSAGE;

  if (error instanceof UnauthorizedError) {
    logger.warn('Tentativa de execução administrativa sem cargo autorizado', metadata);
    userMessage = DEFAULT_UNAUTHORIZED_MESSAGE;
  } else if (error instanceof ValidationError || error instanceof NotFoundError) {
    logger.info('Erro operacional em comando Discord', metadata);
    userMessage = sanitized.message || error.message;
  } else {
    logger.error('Erro inesperado ao executar comando Discord', metadata);
  }

  try {
    await sendEphemeralResponse(interaction, userMessage);
  } catch (replyError) {
    logger.error('Falha ao enviar resposta ephemeral de erro no Discord', {
      commandName: interaction.commandName,
      guildId: interaction.guildId ?? undefined,
      userId: interaction.user?.id,
      error: sanitizeError(replyError),
    });
  }
}
