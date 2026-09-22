import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { listOrganizations } from '../clients/clients.api.js';
import { useSession } from '../auth/useSession.js';
import {
  listTicketAssignees,
  listTickets,
  ticketChannelLabels,
  ticketPriorityLabels,
  ticketStatusLabels,
  ticketTypeLabels,
  type TicketChannel,
  type TicketPriority,
  type TicketStatus,
  type TicketType,
} from './tickets.api.js';

function ageLabel(createdAt: string) {
  const elapsedMs = Math.max(0, Date.now() - new Date(createdAt).getTime());
  const hours = Math.floor(elapsedMs / 3_600_000);
  if (hours < 1) return 'menos de 1h';
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

export function TicketsPage() {
  const session = useSession();
  const workspaceId = session.data?.activeWorkspace?.id ?? '';
  const canCreate = Boolean(session.data?.permissions.includes('tickets.create'));
  const [draftQ, setDraftQ] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<TicketStatus | ''>('');
  const [priority, setPriority] = useState<TicketPriority | ''>('');
  const [type, setType] = useState<TicketType | ''>('');
  const [channel, setChannel] = useState<TicketChannel | ''>('');
  const [organizationId, setOrganizationId] = useState('');
  const [assignedToUserId, setAssignedToUserId] = useState('');
  const [page, setPage] = useState(1);

  const tickets = useQuery({
    queryKey: [
      'workspace-scoped',
      workspaceId,
      'tickets',
      { q, status, priority, type, channel, organizationId, assignedToUserId, page },
    ],
    queryFn: ({ signal }) =>
      listTickets(
        {
          ...(q ? { q } : {}),
          ...(status ? { status } : {}),
          ...(priority ? { priority } : {}),
          ...(type ? { type } : {}),
          ...(channel ? { channel } : {}),
          ...(organizationId ? { organizationId } : {}),
          ...(assignedToUserId ? { assignedToUserId } : {}),
          page,
          pageSize: 20,
        },
        signal,
        workspaceId,
      ),
  });
  const organizations = useQuery({
    queryKey: ['workspace-scoped', workspaceId, 'clients', 'ticket-filter-organizations'],
    queryFn: ({ signal }) => listOrganizations({ pageSize: 100 }, signal),
  });
  const assignees = useQuery({
    queryKey: ['workspace-scoped', workspaceId, 'tickets', 'assignees'],
    queryFn: ({ signal }) => listTicketAssignees(signal, workspaceId),
  });

  function search(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setQ(draftQ.trim());
  }

  function resetFilters() {
    setDraftQ('');
    setQ('');
    setStatus('');
    setPriority('');
    setType('');
    setChannel('');
    setOrganizationId('');
    setAssignedToUserId('');
    setPage(1);
  }

  return (
    <section className="panel">
      <div className="page-header">
        <div>
          <p className="eyebrow">Operação</p>
          <h1>Chamados</h1>
          <p className="lead compact">
            Fila oficial de atendimentos que exigem acompanhamento e histórico.
          </p>
        </div>
        {canCreate ? (
          <Link className="sh-button link-button" to="/tickets/new">
            Novo chamado
          </Link>
        ) : null}
      </div>

      <form className="ticket-filter-bar" onSubmit={search}>
        <label className="ticket-search-field">
          <span>Buscar</span>
          <input
            value={draftQ}
            onChange={(event) => setDraftQ(event.target.value)}
            placeholder="ID, assunto, cliente, empreendimento ou contato"
          />
        </label>
        <label>
          <span>Status</span>
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as TicketStatus | '');
              setPage(1);
            }}
          >
            <option value="">Todos</option>
            {Object.entries(ticketStatusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Prioridade</span>
          <select
            value={priority}
            onChange={(event) => {
              setPriority(event.target.value as TicketPriority | '');
              setPage(1);
            }}
          >
            <option value="">Todas</option>
            {Object.entries(ticketPriorityLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Tipo</span>
          <select
            value={type}
            onChange={(event) => {
              setType(event.target.value as TicketType | '');
              setPage(1);
            }}
          >
            <option value="">Todos</option>
            {Object.entries(ticketTypeLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Canal</span>
          <select
            value={channel}
            onChange={(event) => {
              setChannel(event.target.value as TicketChannel | '');
              setPage(1);
            }}
          >
            <option value="">Todos</option>
            {Object.entries(ticketChannelLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Cliente</span>
          <select
            value={organizationId}
            onChange={(event) => {
              setOrganizationId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Todos</option>
            {organizations.data?.items.map((organization) => (
              <option key={organization.id} value={organization.id}>
                {organization.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Responsável</span>
          <select
            value={assignedToUserId}
            onChange={(event) => {
              setAssignedToUserId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Todos</option>
            {assignees.data?.items.map((assignee) => (
              <option key={assignee.userId} value={assignee.userId}>
                {assignee.name}
              </option>
            ))}
          </select>
        </label>
        <div className="row-actions ticket-filter-actions">
          <button className="button-secondary" type="submit">
            Buscar
          </button>
          <button className="button-secondary" type="button" onClick={resetFilters}>
            Limpar
          </button>
        </div>
      </form>

      {tickets.isPending ? <p>Carregando chamados…</p> : null}
      {tickets.isError ? (
        <div className="callout" role="alert">
          Não foi possível carregar a fila de chamados.
        </div>
      ) : null}
      {tickets.data && tickets.data.items.length === 0 ? (
        <div className="empty-state">
          <strong>Nenhum chamado encontrado.</strong>
          <p>Ajuste os filtros ou registre um novo atendimento.</p>
        </div>
      ) : null}

      {tickets.data && tickets.data.items.length > 0 ? (
        <div className="subpanel compact-panel table-wrap">
          <table>
            <thead>
              <tr>
                <th>Chamado</th>
                <th>Cliente</th>
                <th>Tipo</th>
                <th>Status</th>
                <th>Prioridade</th>
                <th>Responsável</th>
                <th>Idade</th>
              </tr>
            </thead>
            <tbody>
              {tickets.data.items.map((ticket) => (
                <tr key={ticket.id}>
                  <td>
                    <div className="ticket-title-cell">
                      <Link className="text-link" to={`/tickets/${ticket.id}`}>
                        #{ticket.number} · {ticket.subject}
                      </Link>
                      {ticket.project ? <span>{ticket.project.name}</span> : null}
                    </div>
                  </td>
                  <td>{ticket.organization.name}</td>
                  <td>{ticketTypeLabels[ticket.type]}</td>
                  <td>
                    <span className="badge muted">{ticketStatusLabels[ticket.status]}</span>
                  </td>
                  <td>
                    {ticket.priority ? (
                      <span className={`badge priority-${ticket.priority.toLowerCase()}`}>
                        {ticketPriorityLabels[ticket.priority]}
                      </span>
                    ) : (
                      'Não definida'
                    )}
                  </td>
                  <td>{ticket.assignedTo?.name ?? 'Não atribuído'}</td>
                  <td>{ageLabel(ticket.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {tickets.data && tickets.data.pagination.totalPages > 1 ? (
        <div className="pagination">
          <button
            className="button-secondary"
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            Anterior
          </button>
          <span>
            Página {page} de {tickets.data.pagination.totalPages}
          </span>
          <button
            className="button-secondary"
            type="button"
            disabled={page >= tickets.data.pagination.totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            Próxima
          </button>
        </div>
      ) : null}
    </section>
  );
}
