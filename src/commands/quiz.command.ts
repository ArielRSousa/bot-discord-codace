import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { ValidationError } from '../domain/errors';
import type { SystemStatusResult } from '../domain/ports';
import { assertAdminAuthorized } from './auth.guard';
import type { BotCommand } from './types';

export interface SystemStatusReader {
  getStatus(): Promise<SystemStatusResult>;
}

export interface CreateQuizCommandDeps {
  readonly adminRoleIds: readonly string[];
  readonly systemStatusService: SystemStatusReader;
}

export function createQuizCommand(deps: CreateQuizCommandDeps): BotCommand {
  const data = new SlashCommandBuilder()
    .setName('quiz')
    .setDescription('Comandos do sistema de quiz da comunidade coda-ce')
    .addSubcommand((subcommand) =>
      subcommand
        .setName('ping')
        .setDescription('Verifica status operacional do bot (somente administração)'),
    );

  return {
    name: data.name,
    scope: 'shared',
    adminOnly: true,
    data,
    async execute(interaction) {
      assertAdminAuthorized(interaction, deps.adminRoleIds);

      const subcommand = interaction.options.getSubcommand(true);
      if (subcommand !== 'ping') {
        throw new ValidationError(`Subcomando não suportado: ${subcommand}.`);
      }

      const status = await deps.systemStatusService.getStatus();
      const databaseLabel = status.databaseOk
        ? `OK (${status.latencyMs}ms)`
        : 'INDISPONÍVEL';

      await interaction.reply({
        content: [
          '**Status Operacional do Bot**',
          `- Ambiente: \`${status.appEnv}\``,
          `- Banco de dados: \`${databaseLabel}\``,
          `- Uptime: \`${status.uptimeSeconds}s\``,
        ].join('\n'),
        flags: MessageFlags.Ephemeral,
      });
    },
  };
}
