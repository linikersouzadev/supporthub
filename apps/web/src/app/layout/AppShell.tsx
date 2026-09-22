import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { logout, roleLabels } from '../../features/auth/auth.api.js';
import { sessionQueryKey, useSession } from '../../features/auth/useSession.js';
import { WorkspaceSelector } from '../../features/workspace/WorkspaceSelector.js';

export function AppShell() {
  const session = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const switchingWorkspace = useIsMutating({ mutationKey: ['workspace-switch'] }) > 0;
  const pendingOperations = useIsMutating();
  const logoutMutation = useMutation({
    mutationFn: logout,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['workspace-scoped'] });
    },
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: ['workspace-scoped'] });
      queryClient.removeQueries({ queryKey: sessionQueryKey });
      await navigate('/login', { replace: true });
    },
  });

  if (!session.data) return null;
  const canReadTickets = session.data.permissions.includes('tickets.read');
  const canReadClients = session.data.permissions.includes('clients.read');
  const canReadMembers = session.data.permissions.includes('members.read');
  const canReadAudit = session.data.permissions.includes('audit.read');

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <strong className="brand">SupportHub</strong>
          <span className="topbar-context">
            {session.data.activeWorkspace?.name ?? 'Sem Workspace'}
          </span>
        </div>
        <div className="topbar-actions">
          <WorkspaceSelector />
          <div className="identity-summary">
            <strong>{session.data.user.name}</strong>
            <span>{session.data.role ? roleLabels[session.data.role] : 'Sem perfil'}</span>
          </div>
          <button
            className="button-secondary"
            type="button"
            onClick={() => logoutMutation.mutate()}
            disabled={pendingOperations > 0}
          >
            Sair
          </button>
        </div>
      </header>
      <div className="app-body">
        <aside className="sidebar" aria-label="Navegação principal">
          <NavLink to="/" end>
            Início
          </NavLink>
          {canReadTickets ? <NavLink to="/tickets">Chamados</NavLink> : null}
          {canReadClients ? <NavLink to="/clients">Clientes</NavLink> : null}
          {canReadMembers || canReadAudit ? <p className="nav-section">Administração</p> : null}
          {canReadMembers ? <NavLink to="/admin/users">Usuários</NavLink> : null}
          {canReadAudit ? <NavLink to="/admin/audit">Auditoria</NavLink> : null}
        </aside>
        <main
          className="content"
          key={`${session.data.user.id}:${session.data.activeWorkspace?.id ?? ''}`}
        >
          {switchingWorkspace || logoutMutation.isPending ? (
            <p role="status">Atualizando sessão…</p>
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  );
}
