import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '../auth/useSession.js';
import { listOrganizations, type ClientStatus } from './clients.api.js';

export function ClientsPage() {
  const session = useSession();
  const canWrite = Boolean(session.data?.permissions.includes('clients.write'));
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<ClientStatus | ''>('');
  const [page, setPage] = useState(1);

  const organizations = useQuery({
    queryKey: ['workspace-scoped', 'clients', 'organizations', { q, status, page }],
    queryFn: ({ signal }) =>
      listOrganizations(
        {
          ...(q ? { q } : {}),
          ...(status ? { status } : {}),
          page,
          pageSize: 20,
        },
        signal,
      ),
  });

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setQ(searchInput.trim());
  }

  return (
    <section className="panel">
      <div className="page-header">
        <div>
          <p className="eyebrow">Operação</p>
          <h1>Clientes</h1>
          <p className="lead compact">Organizações, empreendimentos e contatos usados como contexto dos atendimentos.</p>
        </div>
        {canWrite ? <Link className="sh-button link-button" to="/clients/new">Cadastrar cliente</Link> : null}
      </div>

      <form className="filter-bar" onSubmit={submitSearch}>
        <label>
          <span>Buscar clientes</span>
          <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Nome do cliente" />
        </label>
        <label>
          <span>Status</span>
          <select value={status} onChange={(event) => { setStatus(event.target.value as ClientStatus | ''); setPage(1); }}>
            <option value="">Todos</option>
            <option value="ACTIVE">Ativos</option>
            <option value="INACTIVE">Inativos</option>
          </select>
        </label>
        <button className="button-secondary" type="submit">Buscar</button>
      </form>

      {organizations.isPending ? <p>Carregando clientes…</p> : null}
      {organizations.isError ? <div className="callout" role="alert">Não foi possível carregar os clientes.</div> : null}
      {organizations.data?.items.length === 0 ? <div className="empty-state">Nenhum cliente cadastrado.</div> : null}
      {organizations.data?.items.length ? (
        <div className="table-wrap subpanel compact-panel">
          <table>
            <thead><tr><th>Cliente</th><th>Empreendimentos</th><th>Contatos</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {organizations.data.items.map((organization) => (
                <tr key={organization.id}>
                  <td><strong>{organization.name}</strong></td>
                  <td>{organization.projectCount}</td>
                  <td>{organization.contactCount}</td>
                  <td><span className={`badge ${organization.status === 'ACTIVE' ? 'success' : 'muted'}`}>{organization.status === 'ACTIVE' ? 'Ativo' : 'Inativo'}</span></td>
                  <td><Link className="text-link" to={`/clients/${organization.id}`}>Abrir</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {organizations.data && organizations.data.pagination.totalPages > 1 ? (
        <nav className="pagination" aria-label="Paginação de clientes">
          <button className="button-secondary" type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Anterior</button>
          <span>Página {organizations.data.pagination.page} de {organizations.data.pagination.totalPages}</span>
          <button className="button-secondary" type="button" disabled={page >= organizations.data.pagination.totalPages} onClick={() => setPage((current) => current + 1)}>Próxima</button>
        </nav>
      ) : null}
    </section>
  );
}
