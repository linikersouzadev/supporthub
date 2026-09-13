import { useQuery } from '@tanstack/react-query';
import { listAuditLogs } from './audit.api.js';

const labels: Record<string, string> = {
  AUTH_LOGIN_SUCCEEDED: 'Login realizado',
  AUTH_LOGIN_FAILED: 'Falha de login',
  AUTH_LOGOUT: 'Logout',
  MEMBER_INVITED: 'Membro convidado',
  INVITATION_REVOKED: 'Convite revogado',
  INVITATION_ACCEPTED: 'Convite aceito',
  MEMBER_ROLE_CHANGED: 'Perfil alterado',
  MEMBER_DISABLED: 'Membro desativado',
  MEMBER_ENABLED: 'Membro reativado',
  WORKSPACE_UPDATED: 'Workspace atualizado',
  ACTIVE_WORKSPACE_CHANGED: 'Workspace ativo alterado',
};

export function AuditPage() {
  const audit = useQuery({
    queryKey: ['workspace-scoped', 'audit'],
    queryFn: ({ signal }) => listAuditLogs(signal),
  });

  return (
    <section className="panel">
      <p className="eyebrow">Administração</p>
      <h1>Auditoria</h1>
      <p className="lead compact">Registro append-only das ações sensíveis deste Workspace.</p>
      {audit.isPending ? <p>Carregando eventos…</p> : null}
      {audit.isError ? <div className="callout" role="alert">Não foi possível carregar a auditoria.</div> : null}
      {audit.data ? (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Data</th><th>Ação</th><th>Ator</th><th>Entidade</th></tr></thead>
            <tbody>
              {audit.data.items.map((item) => (
                <tr key={item.id}>
                  <td>{new Date(item.createdAt).toLocaleString('pt-BR')}</td>
                  <td>{labels[item.action] ?? item.action}</td>
                  <td>{item.actor?.name ?? 'Sistema/indisponível'}</td>
                  <td>{item.entityType}{item.entityId ? ` · ${item.entityId.slice(0, 8)}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {audit.data.items.length === 0 ? <p className="muted-text">Nenhum evento auditável registrado.</p> : null}
        </div>
      ) : null}
    </section>
  );
}
