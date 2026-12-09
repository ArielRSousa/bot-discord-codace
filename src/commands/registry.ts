import { sanitizeError } from '../config/logger';
import type { LoggerPort } from '../domain/ports';
import { createDevPingCommand } from './dev-ping.command';
import {
  respondWithInteractionError,
  sendEphemeralResponse,
} from './error-responder';
import { createQuizCommand, type SystemStatusReader } from './quiz.command';
import type {
  BotCommand,
  CommandInteractionContext,
  SlashCommandJsonBody,
} from './types';

export interface CreateCommandRegistryDeps {
  readonly appEnv: 'development' | 'production';
  readonly adminRoleIds: readonly string[];
  readonly systemStatusService: SystemStatusReader;
  readonly logger: LoggerPort;
}

export interface CommandRegistry {
  getCommandNames(): string[];
  hasCommand(name: string): boolean;
  getRestPayload(): SlashCommandJsonBody[];
  handleInteraction(interaction: CommandInteractionContext): Promise<void>;
}

export function createCommandRegistry(
  deps: CreateCommandRegistryDeps,
): CommandRegistry {
  const allCommands: BotCommand[] = [
    createQuizCommand({
      adminRoleIds: deps.adminRoleIds,
      systemStatusService: deps.systemStatusService,
    }),
    createDevPingCommand({
      systemStatusService: deps.systemStatusService,
    }),
  ];

  const activeCommands = allCommands.filter(
    (command) => deps.appEnv !== 'production' || command.scope !== 'dev-only',
  );

  const commandMap = new Map<string, BotCommand>(
    activeCommands.map((command) => [command.name, command]),
  );

  return {
    getCommandNames(): string[] {
      return Array.from(commandMap.keys());
    },

    hasCommand(name: string): boolean {
      return commandMap.has(name);
    },

    getRestPayload(): SlashCommandJsonBody[] {
      return Array.from(commandMap.values()).map((command) => command.data.toJSON());
    },

    async handleInteraction(interaction: CommandInteractionContext): Promise<void> {
      const command = commandMap.get(interaction.commandName);

      if (!command) {
        deps.logger.warn('Comando não disponível para este ambiente', {
          commandName: interaction.commandName,
          appEnv: deps.appEnv,
          guildId: interaction.guildId ?? undefined,
          userId: interaction.user?.id,
        });

        try {
          await sendEphemeralResponse(
            interaction,
            'Este comando não está disponível neste ambiente.',
          );
        } catch (replyError) {
          deps.logger.error('Falha ao responder comando indisponível no Discord', {
            commandName: interaction.commandName,
            error: sanitizeError(replyError),
          });
        }
        return;
      }

      try {
        await command.execute(interaction);
      } catch (error) {
        await respondWithInteractionError(interaction, error, deps.logger);
      }
    },
  };
}
