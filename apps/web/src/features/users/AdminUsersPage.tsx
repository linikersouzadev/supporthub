import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { roleLabels } from '../auth/auth.api.js';
import type { Role } from '../auth/auth.types.js';
import { useSession } from '../auth/useSession.js';
import {
  changeMemberRole,
  disableMember,
  enableMember,
  inviteMember,
  listInvitations,
  listMembers,
  revokeInvitation,
} from './users.api.js';

const roles: Role[] = ['ADMIN', 'MANAGER', 'SUPPORT', 'ANALYST'];

export function AdminUsersPage() {
  const session = useSession();
  const queryClient = useQueryClient();
  const canInvite = Boolean(session.data?.permissions.includes('members.invite'));
  const canChangeRole = Boolean(session.data?.permissions.includes('members.change_role'));
  const canDisable = Boolean(session.data?.permissions.includes('members.disable'));
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('SUPPORT');
  const [activationUrl, setActivationUrl] = useState<string | null>(null);

  const members = useQuery({
    queryKey: ['workspace-scoped', 'members'],
    queryFn: ({ signal }) => listMembers(signal),
  });
  const invitations = useQuery({
    queryKey: ['workspace-scoped', 'invitations'],
    queryFn: ({ signal }) => listInvitations(signal),
    enabled: canInvite,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['workspace-scoped'] });
  };

  const invite = useMutation({
    mutationFn: () => inviteMember(email, role),
    onSuccess: async (result) => {
      setActivationUrl(result.activationUrl);
      setEmail('');
      await refresh();
    },
  });
  const roleMutation = useMutation({
    mutationFn: ({ userId, nextRole }: { userId: string; nextRole: Role }) => changeMemberRole(userId, nextRole),
    onSuccess: refresh,
  });
  const statusMutation = useMutation({
    mutationFn: ({ userId, enable }: { userId: string; enable: boolean }) => enable ? enableMember(userId) : disableMember(userId),
    onSuccess: refresh,
  });
  const revoke = useMutation({
    mutationFn: revokeInvitation,
    onSuccess: refresh,
  });

  function submitInvite(event: FormEvent) {
    event.preventDefault();
    setActivationUrl(null);
    invite.mutate();
  }

  return (
    <section className="panel">
      <div className="page-header">
        <div><p className="eyebrow">Administração</p><h1>Usuários</h1></div>
      </div>

      {canInvite ? (
        <section className="subpanel" aria-labelledby="invite-title">
          <h2 id="invite-title">Convidar usuário</h2>
          <form className="inline-form" onSubmit={submitInvite}>
            <label><span>E-mail</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
            <label><span>Perfil</span><select value={role} onChange={(event) => setRole(event.target.value as Role)}>{roles.map((item) => <option key={item} value={item}>{roleLabels[item]}</option>)}</select></label>
            <button className="sh-button" type="submit" disabled={invite.isPending}>{invite.isPending ? 'Criando…' : 'Criar convite'}</button>
          </form>
          <p className="helper-text">O envio automático por e-mail será implementado posteriormente.</p>
          {invite.isError ? <div className="callout" role="alert">{invite.error instanceof Error ? invite.error.message : 'Falha ao criar convite.'}</div> : null}
          {activationUrl ? (
            <div className="activation-link" role="status">
              <div><strong>Link criado.</strong><br /><code>{activationUrl}</code></div>
              <button className="button-secondary" type="button" onClick={() => void navigator.clipboard.writeText(activationUrl)}>Copiar link</button>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="subpanel">
        <h2>Membros</h2>
        {members.isPending ? <p>Carregando membros…</p> : null}
        {members.isError ? <div className="callout" role="alert">Não foi possível carregar os membros.</div> : null}
        {members.data ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Status</th><th>Ações</th></tr></thead>
              <tbody>
                {members.data.items.map((member) => (
                  <tr key={member.membershipId}>
                    <td>{member.name}</td><td>{member.email}</td>
                    <td>
                      {canChangeRole ? (
                        <select
                          aria-label={`Perfil de ${member.name}`}
                          value={member.role}
                          onChange={(event) => {
                            const nextRole = event.target.value as Role;
                            if (member.role === 'ADMIN' && nextRole !== 'ADMIN' && !window.confirm(`Alterar o perfil de ${member.name}?`)) return;
                            roleMutation.mutate({ userId: member.userId, nextRole });
                          }}
                        >
                          {roles.map((item) => <option key={item} value={item}>{roleLabels[item]}</option>)}
                        </select>
                      ) : roleLabels[member.role]}
                    </td>
                    <td><span className={`badge ${member.status === 'ACTIVE' ? 'success' : 'muted'}`}>{member.status === 'ACTIVE' ? 'Ativo' : member.status === 'DISABLED' ? 'Desativado' : 'Pendente'}</span></td>
                    <td>
                      {canDisable ? (
                        member.status === 'ACTIVE' ? (
                          <button className="button-danger-ghost" type="button" onClick={() => window.confirm(`Desativar ${member.name}?`) && statusMutation.mutate({ userId: member.userId, enable: false })}>Desativar</button>
                        ) : (
                          <button className="button-secondary" type="button" onClick={() => statusMutation.mutate({ userId: member.userId, enable: true })}>Reativar</button>
                        )
                      ) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      {canInvite ? (
        <section className="subpanel">
          <h2>Convites pendentes</h2>
          {invitations.data?.items.length === 0 ? <p className="muted-text">Nenhum convite pendente.</p> : null}
          {invitations.data?.items.map((item) => (
            <div className="list-row" key={item.id}>
              <div><strong>{item.email}</strong><span>{roleLabels[item.role]} · expira em {new Date(item.expiresAt).toLocaleString('pt-BR')}</span></div>
              <button className="button-danger-ghost" type="button" onClick={() => window.confirm(`Revogar convite de ${item.email}?`) && revoke.mutate(item.id)}>Revogar</button>
            </div>
          ))}
        </section>
      ) : null}
    </section>
  );
}
