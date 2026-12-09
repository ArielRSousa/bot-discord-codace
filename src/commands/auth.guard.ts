import { UnauthorizedError } from '../domain/errors';
import type { AdminAuthContext, MemberWithRoles } from './types';

/**
 * Extrai os IDs de cargo de um membro a partir tanto do GuildMemberRoleManager
 * do discord.js quanto de arrays simples presentes em payloads crus ou mocks.
 */
export function extractMemberRoleIds(member: MemberWithRoles | null | undefined): string[] {
  if (!member) {
    return [];
  }

  if (Array.isArray(member.roles)) {
    return member.roles.filter((roleId): roleId is string => typeof roleId === 'string');
  }

  if ('cache' in member.roles && member.roles.cache) {
    return Array.from(member.roles.cache.keys());
  }

  return [];
}

/**
 * Autoriza exclusivamente membros em guild que possuam ao menos um cargo
 * explicitamente listado em `ADMIN_ROLE_IDS`. Permissão nativa `Administrator`
 * do Discord é propositalmente ignorada.
 */
export function assertAdminAuthorized(
  context: AdminAuthContext,
  adminRoleIds: readonly string[],
): void {
  if (!context.inGuild()) {
    throw new UnauthorizedError(
      'Este comando só pode ser utilizado dentro do servidor configurado.',
    );
  }

  if (adminRoleIds.length === 0) {
    throw new UnauthorizedError(
      'Nenhum cargo administrativo configurado para este ambiente.',
    );
  }

  const memberRoleIds = extractMemberRoleIds(context.member);
  const hasConfiguredAdminRole = memberRoleIds.some((roleId) => adminRoleIds.includes(roleId));

  if (!hasConfiguredAdminRole) {
    throw new UnauthorizedError(
      'Acesso negado. Este comando é restrito aos cargos administrativos configurados.',
    );
  }
}
