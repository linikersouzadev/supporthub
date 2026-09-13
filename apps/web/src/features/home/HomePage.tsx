import { roleLabels } from '../auth/auth.api.js';
import { useSession } from '../auth/useSession.js';

export function HomePage() {
  const session = useSession();
  if (!session.data) return null;

  return (
    <section className="panel">
      <p className="eyebrow">Bloco 3 · Contexto de clientes</p>
      <h1>Ambiente autenticado do SupportHub</h1>
      <p className="lead compact">
        Identidade e autorização seguem ativas, e o cadastro de clientes, empreendimentos e contatos já está disponível para sustentar os próximos atendimentos.
      </p>
      <dl className="detail-grid">
        <div><dt>Usuário</dt><dd>{session.data.user.name}</dd></div>
        <div><dt>Workspace</dt><dd>{session.data.activeWorkspace?.name ?? 'Nenhum selecionado'}</dd></div>
        <div><dt>Perfil</dt><dd>{session.data.role ? roleLabels[session.data.role] : 'Sem perfil ativo'}</dd></div>
      </dl>
      {!session.data.activeWorkspace ? (
        <div className="callout warning" role="status">
          Selecione um Workspace para acessar recursos internos.
        </div>
      ) : null}
    </section>
  );
}
