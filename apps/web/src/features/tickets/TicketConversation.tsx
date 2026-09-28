import { allowsMessage, MESSAGE_PERMISSIONS } from '@supporthub/domain';
import { useInfiniteQuery, useIsMutating, useMutation, useQuery } from '@tanstack/react-query';
import { useId, useRef, useState, type FormEvent } from 'react';
import { AttachmentItems, AttachmentPicker } from './TicketAttachments.js';
import { useAttachmentUploads } from './useAttachmentUploads.js';
import { ApiError } from '../../shared/api/http.js';
import { listContacts } from '../clients/clients.api.js';
import {
  getTimeline,
  postMessage,
  resolutionCauseLabels,
  type MessageDraft,
  type MessageKind,
  type TimelineEvent,
} from './conversation.api.js';
import {
  ticketChannelLabels,
  ticketPriorityLabels,
  ticketStatusLabels,
  ticketTypeLabels,
  type Ticket,
} from './tickets.api.js';

export const messageLabels: Record<MessageKind, string> = {
  PUBLIC_REPLY: 'Resposta pública',
  INTERNAL_NOTE: 'Nota interna',
  CUSTOMER_MESSAGE: 'Mensagem do cliente',
};
const actionLabels: Record<MessageKind, string> = {
  PUBLIC_REPLY: 'Registrar resposta',
  INTERNAL_NOTE: 'Adicionar nota interna',
  CUSTOMER_MESSAGE: 'Registrar mensagem do cliente',
};
const eventLabels: Record<string, string> = {
  TICKET_CREATED: 'Chamado criado',
  TICKET_UPDATED: 'Classificação atualizada',
  TICKET_PRIORITY_CHANGED: 'Prioridade alterada',
  TICKET_ASSIGNEE_CHANGED: 'Responsável alterado',
  TICKET_STATUS_CHANGED: 'Estado alterado',
  TICKET_RESOLVED: 'Chamado resolvido',
  TICKET_CLOSED: 'Chamado fechado',
  TICKET_REOPENED: 'Chamado reaberto',
  TICKET_HISTORY_INITIALIZED: 'Histórico inicializado',
};
const fieldLabels: Record<string, string> = {
  subject: 'Assunto',
  type: 'Tipo',
  channel: 'Canal',
  priority: 'Prioridade',
  status: 'Estado',
  assignedToName: 'Responsável',
  resolutionSummary: 'Resumo da resolução (interno)',
  resolutionCause: 'Causa',
  resolvedAt: 'Resolvido em',
  closedAt: 'Fechado em',
  reopenCount: 'Reaberturas',
  lastReopenedAt: 'Última reabertura',
};
export function formatTicketDate(value: string) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(value),
  );
}
function fieldValue(field: string, value: string | number | null | undefined) {
  if (value === null || value === undefined) return 'Não informado';
  const labels: Record<string, Record<string, string>> = {
    status: ticketStatusLabels,
    type: ticketTypeLabels,
    channel: ticketChannelLabels,
    priority: ticketPriorityLabels,
    resolutionCause: resolutionCauseLabels,
  };
  if (field.endsWith('At') && typeof value === 'string') return formatTicketDate(value);
  return labels[field]?.[String(value)] ?? String(value);
}
function EventCard({
  event,
  ticketId,
  workspaceId,
}: {
  event: TimelineEvent;
  ticketId: string;
  workspaceId: string;
}) {
  const message = event.message;
  const payload = event.payload;
  const changes = Object.entries(payload.after ?? {}).filter(
    ([field, value]) =>
      fieldLabels[field] && (event.type === 'TICKET_CREATED' || payload.before?.[field] !== value),
  );
  return (
    <li
      className={`timeline-event ${message?.kind === 'INTERNAL_NOTE' ? 'timeline-note' : message ? 'timeline-message' : 'timeline-system'}`}
    >
      <article>
        <header className="timeline-heading">
          <strong>
            {message
              ? messageLabels[message.kind]
              : (eventLabels[event.type] ?? 'Evento registrado')}
          </strong>
          <time dateTime={event.occurredAt}>{formatTicketDate(event.occurredAt)}</time>
        </header>
        {message ? (
          <>
            <p className="timeline-byline">
              {message.kind === 'CUSTOMER_MESSAGE'
                ? `${message.contact?.name ?? 'Cliente não identificado'} · registrado por ${message.recordedBy.name}`
                : message.recordedBy.name}
            </p>
            <p className="ticket-description">{message.content}</p>
            <AttachmentItems
              items={message.attachments ?? []}
              ticketId={ticketId}
              workspaceId={workspaceId}
            />
          </>
        ) : (
          <>
            <p className="timeline-byline">{event.actor.name ?? 'Sistema'}</p>
            {payload.reason ? <p className="ticket-description">{payload.reason}</p> : null}
            {event.type === 'TICKET_HISTORY_INITIALIZED' ? (
              <p>
                Retrato do chamado na ativação da timeline.{' '}
                {payload.creationRecovered
                  ? 'A criação foi recuperada da auditoria.'
                  : 'A criação original não pôde ser recuperada com segurança.'}{' '}
                {payload.skippedEvents
                  ? `${payload.skippedEvents} registro(s) incompleto(s) não foram importados.`
                  : ''}
              </p>
            ) : null}
            {changes.length ? (
              <details className="timeline-changes">
                <summary>Ver alterações</summary>
                <dl>
                  {changes.map(([field, value]) => (
                    <div key={field}>
                      <dt>{fieldLabels[field]}</dt>
                      <dd>
                        {payload.before && field in payload.before
                          ? `${fieldValue(field, payload.before[field])} → `
                          : ''}
                        {fieldValue(field, value)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
            ) : null}
            {event.type === 'TICKET_ASSIGNEE_CHANGED' &&
            !('assignedToName' in (payload.after ?? {})) ? (
              <p>Responsável alterado conforme auditoria legada; nome histórico indisponível.</p>
            ) : null}
          </>
        )}
        {payload.origin === 'LEGACY_AUDIT' ? (
          <p className="timeline-provenance">
            Importado da auditoria do Bloco 4 em {formatTicketDate(event.recordedAt)}. Nome do autor
            consultado na importação.
          </p>
        ) : null}
      </article>
    </li>
  );
}

export function TicketTimeline({
  ticketId,
  workspaceId,
}: {
  ticketId: string;
  workspaceId: string;
}) {
  const timeline = useInfiniteQuery({
    queryKey: ['workspace-scoped', workspaceId, 'tickets', ticketId, 'timeline'],
    queryFn: ({ pageParam, signal }) => getTimeline(ticketId, workspaceId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => (page.pagination.hasMore ? page.pagination.before : undefined),
  });
  const unique = new Map(
    (timeline.data?.pages.flatMap((page) => page.items) ?? []).map((event) => [event.id, event]),
  );
  const events = [...unique.values()].sort((a, b) => a.sequence - b.sequence);
  return (
    <section className="subpanel" aria-label="Conversa e histórico">
      <h2>Conversa e histórico</h2>
      {timeline.isPending ? <p role="status">Carregando histórico…</p> : null}
      {timeline.isError ? (
        <div className="callout" role="alert">
          Não foi possível carregar o histórico.{' '}
          <button
            type="button"
            className="button-secondary"
            onClick={() => {
              void timeline.refetch();
            }}
          >
            Tentar novamente
          </button>
        </div>
      ) : null}
      {timeline.hasNextPage ? (
        <button
          type="button"
          className="button-secondary"
          disabled={timeline.isFetchingNextPage}
          onClick={() => {
            void timeline.fetchNextPage();
          }}
        >
          {timeline.isFetchingNextPage ? 'Carregando…' : 'Carregar registros anteriores'}
        </button>
      ) : null}
      {!timeline.isPending && !timeline.isError && events.length === 0 ? (
        <p>Nenhum registro de histórico disponível.</p>
      ) : null}
      <ol className="ticket-timeline" aria-label="Histórico do chamado">
        {events.map((event) => (
          <EventCard key={event.id} event={event} ticketId={ticketId} workspaceId={workspaceId} />
        ))}
      </ol>
    </section>
  );
}

export function MessageComposer({
  ticket,
  permissions,
  onChanged,
}: {
  ticket: Ticket;
  permissions: string[];
  onChanged: () => Promise<void>;
}) {
  const [kind, setKind] = useState<MessageKind>('INTERNAL_NOTE');
  const [content, setContent] = useState('');
  const uploads = useAttachmentUploads(ticket.id, ticket.workspaceId, kind);
  const ticketBusy =
    useIsMutating({ mutationKey: ['ticket-operation', ticket.workspaceId, ticket.id] }) > 0;
  const [contactId, setContactId] = useState('');
  const [success, setSuccess] = useState('');
  const draft = useRef({ kind, content, contactId });
  const attempt = useRef<{ signature: string; clientMessageId: string } | null>(null);
  const descriptionId = useId();
  const canCreate = (candidate: MessageKind) =>
    permissions.includes(MESSAGE_PERMISSIONS[candidate]);
  const choices = (Object.keys(messageLabels) as MessageKind[]).filter(canCreate);
  const contacts = useQuery({
    queryKey: ['workspace-scoped', ticket.workspaceId, 'tickets', ticket.id, 'contacts'],
    queryFn: ({ signal }) =>
      listContacts(
        { organizationId: ticket.organizationId, status: 'ACTIVE', pageSize: 100 },
        signal,
      ),
    enabled: kind === 'CUSTOMER_MESSAGE' && canCreate('CUSTOMER_MESSAGE'),
  });
  const mutation = useMutation({
    mutationKey: ['ticket-operation', ticket.workspaceId, ticket.id],
    mutationFn: (input: MessageDraft) => postMessage(ticket.id, ticket.workspaceId, input),
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) await onChanged();
    },
    onSuccess: async (_response, submitted) => {
      const current = draft.current;
      if (
        current.kind === submitted.kind &&
        current.content.trim() === submitted.content &&
        (current.kind !== 'CUSTOMER_MESSAGE' ||
          (current.contactId || null) === (submitted.contactId ?? null))
      ) {
        setContent('');
        draft.current = { ...current, content: '' };
        attempt.current = null;
      }
      uploads.committed(submitted.attachmentIds ?? []);
      setSuccess('Registro salvo.');
      await onChanged();
    },
  });
  function edit(next: Partial<typeof draft.current>) {
    const updated = { ...draft.current, ...next };
    draft.current = updated;
    setKind(updated.kind);
    setContent(updated.content);
    setContactId(updated.contactId);
    setSuccess('');
    // A changed payload is a new logical send; retries without edits reuse their key.
    attempt.current = null;
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (
      mutation.isPending ||
      ticketBusy ||
      !uploads.ready ||
      !canCreate(kind) ||
      !allowsMessage(ticket.status, kind) ||
      !content.trim()
    )
      return;
    const payload = {
      kind,
      content: content.trim(),
      ...(uploads.ids.length ? { attachmentIds: [...uploads.ids].sort() } : {}),
      ...(kind === 'CUSTOMER_MESSAGE' ? { contactId: contactId || null } : {}),
    };
    const signature = JSON.stringify(payload);
    if (!attempt.current || attempt.current.signature !== signature)
      attempt.current = { signature, clientMessageId: crypto.randomUUID() };
    mutation.mutate({ ...payload, clientMessageId: attempt.current.clientMessageId });
  }
  if (choices.length === 0)
    return <p className="callout">Seu perfil permite consultar a conversa.</p>;
  const allowed = allowsMessage(ticket.status, kind) && canCreate(kind);
  return (
    <section className="subpanel">
      <h2>Registrar interação</h2>
      <form className="form-stack" onSubmit={submit}>
        <label>
          <span>Modalidade</span>
          <select
            value={kind}
            disabled={uploads.items.length > 0 || mutation.isPending}
            onChange={(event) => edit({ kind: event.target.value as MessageKind })}
          >
            {choices.map((option) => (
              <option key={option} value={option}>
                {messageLabels[option]}
              </option>
            ))}
          </select>
        </label>
        <p id={descriptionId} className="field-hint">
          {kind === 'INTERNAL_NOTE'
            ? 'Visível somente para a equipe interna.'
            : kind === 'PUBLIC_REPLY'
              ? 'Registro da resposta ao cliente. O sistema ainda não envia ao canal externo.'
              : 'Registre uma mensagem recebida por outro canal. Sua autoria como registrador será preservada.'}
        </p>
        {kind === 'CUSTOMER_MESSAGE' ? (
          <label>
            <span>Contato da mensagem</span>
            <select
              value={contactId}
              onChange={(event) => edit({ contactId: event.target.value })}
              disabled={contacts.isPending}
            >
              <option value="">Não identificado</option>
              {contacts.data?.items
                .filter(
                  (contact) =>
                    !ticket.projectId ||
                    !contact.projectId ||
                    ticket.projectId === contact.projectId,
                )
                .map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contact.name}
                  </option>
                ))}
            </select>
          </label>
        ) : null}
        {kind === 'CUSTOMER_MESSAGE' && contacts.isError ? (
          <p role="alert">
            Não foi possível carregar os contatos.{' '}
            <button
              type="button"
              className="button-secondary"
              onClick={() => {
                void contacts.refetch();
              }}
            >
              Recarregar contatos
            </button>
          </p>
        ) : null}
        <label>
          <span>Conteúdo da mensagem</span>
          <textarea
            value={content}
            onChange={(event) => edit({ content: event.target.value })}
            aria-describedby={descriptionId}
            rows={5}
            minLength={1}
            maxLength={8000}
            required
          />
        </label>
        {permissions.includes('tickets.attachments.create') ? (
          <AttachmentPicker uploads={uploads} disabled={!allowed || mutation.isPending} />
        ) : null}
        {uploads.items.length > 0 ? (
          <p className="field-hint">
            Remova os arquivos selecionados antes de trocar a modalidade.
          </p>
        ) : null}
        {!allowed ? (
          <p className="callout">
            {ticket.status === 'RESOLVED'
              ? 'Este chamado aceita apenas notas internas. Reabra para continuar a conversa com o cliente.'
              : 'Reabra ou recupere o chamado para registrar novas interações.'}
          </p>
        ) : null}
        {mutation.isError ? (
          <p className="callout" role="alert">
            {mutation.error.message} Seu texto foi preservado.
          </p>
        ) : null}
        {success ? <p role="status">{success}</p> : null}
        <button
          className="sh-button"
          type="submit"
          disabled={
            !allowed || ticketBusy || mutation.isPending || !uploads.ready || !content.trim()
          }
        >
          {mutation.isPending ? 'Registrando…' : actionLabels[kind]}
        </button>
      </form>
    </section>
  );
}
