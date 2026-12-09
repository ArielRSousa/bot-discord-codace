import type {
  MessageFlags,
  SlashCommandBuilder,
  SlashCommandOptionsOnlyBuilder,
  SlashCommandSubcommandsOnlyBuilder,
} from 'discord.js';

export type CommandScope = 'shared' | 'dev-only';

export type SlashCommandDefinition =
  | SlashCommandBuilder
  | SlashCommandSubcommandsOnlyBuilder
  | SlashCommandOptionsOnlyBuilder;

export type SlashCommandJsonBody = ReturnType<SlashCommandBuilder['toJSON']>;

export interface RoleCacheLike {
  keys(): IterableIterator<string>;
}

export interface RoleManagerLike {
  readonly cache: RoleCacheLike;
}

export interface MemberWithRoles {
  readonly roles: readonly string[] | RoleManagerLike;
}

export interface AdminAuthContext {
  inGuild(): boolean;
  readonly member: MemberWithRoles | null | undefined;
}

export interface ErrorRespondableInteraction {
  readonly replied: boolean;
  readonly deferred: boolean;
  readonly commandName?: string;
  readonly guildId?: string | null;
  readonly user?: { readonly id: string };
  reply(options: { content: string; flags: MessageFlags.Ephemeral }): Promise<unknown>;
  followUp(options: { content: string; flags: MessageFlags.Ephemeral }): Promise<unknown>;
  editReply(options: { content: string }): Promise<unknown>;
}

export interface CommandInteractionContext
  extends AdminAuthContext,
    ErrorRespondableInteraction {
  readonly commandName: string;
  readonly options: {
    getSubcommand(required: true): string;
  };
}

export interface BotCommand {
  readonly name: string;
  readonly scope: CommandScope;
  readonly adminOnly: boolean;
  readonly data: SlashCommandDefinition;
  execute(interaction: CommandInteractionContext): Promise<void>;
}
