import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import type { SystemStatusReader } from './quiz.command';
import type { BotCommand } from './types';

export interface CreateDevPingCommandDeps {
  readonly systemStatusService: SystemStatusReader;
}

export function createDevPingCommand(deps: CreateDevPingCommandDeps): BotCommand {
  const data = new SlashCommandBuilder()
    .setName('dev-ping')
    .setDescription('[DEV] Diagnóstico rápido do ambiente de desenvolvimento');

  return {
    name: data.name,
    scope: 'dev-only',
    adminOnly: false,
    data,
    async execute(interaction) {
      const status = await deps.systemStatusService.getStatus();
      const databaseLabel = status.databaseOk
        ? `OK (${status.latencyMs}ms)`
        : 'INDISPONÍVEL';

      await interaction.reply({
        content: [
          '**[DEV] Diagnóstico do Ambiente**',
          `- Ambiente: \`${status.appEnv}\``,
          `- Servidor (Guild): \`${status.guildId}\``,
          `- Banco de dados: \`${databaseLabel}\``,
          `- Uptime: \`${status.uptimeSeconds}s\``,
          '- Comandos exclusivos de desenvolvimento ativos.',
        ].join('\n'),
        flags: MessageFlags.Ephemeral,
      });
    },
  };
}
