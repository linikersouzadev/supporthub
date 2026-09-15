import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSession } from '../auth/useSession.js';
import {
  assignTicket,
  getTicket,
  listTicketAssignees,
  ticketChannelLabels,
  ticketPriorityLabels,
  ticketStatusLabels,
  ticketTypeLabels,
  updateTicket,
  type Ticket,
  type TicketChannel,
  type TicketPriority,
  type TicketType,
} from './tickets.api.js';

function dateTime(value: string) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
}

export function TicketDetailPage() {
  const { ticketId } = useParams();
  const id = ticketId ?? '';
  const session = useSession();
  const queryClient = useQueryClient();
  const canUpdate = Boolean(session.data?.permissions.includes('tickets.update'));
  const canAssign = Boolean(session.data?.permissions.includes('tickets.assign'));
  const ticket = useQuery({
    queryKey: ['workspace-scoped', 'tickets', 'detail', id],
    queryFn: ({ signal }) => getTicket(id, signal),
    enabled: Boolean(id),
  });
  const assignees = useQuery({
    queryKey: ['workspace-scoped', 'tickets', 'assignees'],
    queryFn: ({ signal }) => listTicketAssignees(signal),
    enabled: canAssign,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['workspace-scoped', 'tickets'] });
  };

  if (ticket.isPending) return <section className="panel"><p>Carregando chamado…</p></section>;
  if (ticket.isError || !ticket.data) {
    return <section className="panel"><div className="callout" role="alert">Não foi possível carregar este chamado.</div><Link className="text-link" to="/tickets">Voltar para chamados</Link></section>;
  }

  return (
    <section className="panel">
      <div className="page-header">
        <div>
          <p className="eyebrow">Chamado #{ticket.data.number}</p>
          <h1>{ticket.data.subject}</h1>
          <p className="lead compact">Criado em {dateTime(ticket.data.createdAt)} por {ticket.data.createdBy.name}.</p>
        </div>
        <Link className="button-secondary link-button" to="/tickets">Voltar</Link>
      </div>

      <div className="ticket-detail-layout">
        <div>
          <section className="subpanel">
            <div className="section-heading"><div><h2>Descrição inicial</h2></div></div>
            <p className="ticket-description">{ticket.data.description}</p>
          </section>

          <section className="subpanel">
            <div className="section-heading"><div><h2>Contexto do cliente</h2></div></div>
            <dl className="detail-grid">
              <div><dt>Cliente</dt><dd><Link className="text-link" to={`/clients/${ticket.data.organization.id}`}>{ticket.data.organization.name}</Link></dd></div>
              <div><dt>Empreendimento</dt><dd>{ticket.data.project?.name ?? 'Não informado'}</dd></div>
              <div><dt>Contato</dt><dd>{ticket.data.contact?.name ?? 'Não identificado'}</dd></div>
              <div><dt>Canal</dt><dd>{ticketChannelLabels[ticket.data.channel]}</dd></div>
            </dl>
          </section>

          <div className="callout warning history-note" role="status">
            Comunicação, notas internas e timeline imutável entram no próximo bloco. Esta etapa preserva apenas o registro inicial e a classificação do chamado.
          </div>
        </div>

        <aside className="ticket-side-panel">
          <section className="subpanel">
            <h2>Classificação</h2>
            {canUpdate ? <TicketClassificationForm ticket={ticket.data} onChanged={refresh} /> : (
              <dl className="detail-grid ticket-side-grid">
                <div><dt>Status</dt><dd>{ticketStatusLabels[ticket.data.status]}</dd></div>
                <div><dt>Tipo</dt><dd>{ticketTypeLabels[ticket.data.type]}</dd></div>
                <div><dt>Prioridade</dt><dd>{ticket.data.priority ? ticketPriorityLabels[ticket.data.priority] : 'Não definida'}</dd></div>
              </dl>
            )}
          </section>

          <section className="subpanel">
            <h2>Responsável</h2>
            {canAssign ? (
              <AssignmentControl
                ticket={ticket.data}
                assignees={assignees.data?.items ?? []}
                onChanged={refresh}
              />
            ) : <p>{ticket.data.assignedTo?.name ?? 'Não atribuído'}</p>}
          </section>
        </aside>
      </div>
    </section>
  );
}

function TicketClassificationForm({ ticket, onChanged }: { ticket: Ticket; onChanged: () => Promise<void> }) {
  const [subject, setSubject] = useState(ticket.subject);
  const [type, setType] = useState<TicketType>(ticket.type);
  const [channel, setChannel] = useState<TicketChannel>(ticket.channel);
  const [priority, setPriority] = useState<TicketPriority | ''>(ticket.priority ?? '');
  useEffect(() => {
    setSubject(ticket.subject);
    setType(ticket.type);
    setChannel(ticket.channel);
    setPriority(ticket.priority ?? '');
  }, [ticket]);

  const mutation = useMutation({
    mutationFn: () => updateTicket(ticket.id, { subject, type, channel, priority: priority || null }),
    onSuccess: onChanged,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    mutation.mutate();
  }

  return (
    <form className="form-stack" onSubmit={submit}>
      <label><span>Assunto</span><input value={subject} onChange={(event) => setSubject(event.target.value)} minLength={3} maxLength={200} required /></label>
      <label><span>Status</span><input value={ticketStatusLabels[ticket.status]} disabled readOnly /></label>
      <label><span>Tipo</span><select value={type} onChange={(event) => setType(event.target.value as TicketType)}>{Object.entries(ticketTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label><span>Canal</span><select value={channel} onChange={(event) => setChannel(event.target.value as TicketChannel)}>{Object.entries(ticketChannelLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label><span>Prioridade</span><select value={priority} onChange={(event) => setPriority(event.target.value as TicketPriority | '')}><option value="">Não definida</option>{Object.entries(ticketPriorityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {mutation.isError ? <div className="callout" role="alert">{mutation.error instanceof Error ? mutation.error.message : 'Não foi possível atualizar o chamado.'}</div> : null}
      <button className="sh-button" type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Salvando…' : 'Salvar classificação'}</button>
    </form>
  );
}

function AssignmentControl({ ticket, assignees, onChanged }: { ticket: Ticket; assignees: Array<{ userId: string; name: string }>; onChanged: () => Promise<void> }) {
  const [userId, setUserId] = useState(ticket.assignedToUserId ?? '');
  useEffect(() => setUserId(ticket.assignedToUserId ?? ''), [ticket.assignedToUserId]);
  const mutation = useMutation({
    mutationFn: () => assignTicket(ticket.id, userId || null),
    onSuccess: onChanged,
  });
  return (
    <div className="form-stack">
      <label><span>Responsável atual</span><select value={userId} onChange={(event) => setUserId(event.target.value)}><option value="">Não atribuído</option>{assignees.map((assignee) => <option key={assignee.userId} value={assignee.userId}>{assignee.name}</option>)}</select></label>
      {mutation.isError ? <div className="callout" role="alert">{mutation.error instanceof Error ? mutation.error.message : 'Não foi possível atribuir o chamado.'}</div> : null}
      <button className="button-secondary" type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending}>{mutation.isPending ? 'Atribuindo…' : 'Atualizar responsável'}</button>
    </div>
  );
}
