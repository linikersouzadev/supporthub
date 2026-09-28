import { ATTACHMENT_ACCEPT, formatAttachmentSize } from '@supporthub/domain';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { useId } from 'react';
import { attachmentDownload, listAttachments, type AttachmentItem } from './attachments.api.js';
import type { useAttachmentUploads } from './useAttachmentUploads.js';

export function AttachmentPicker({
  uploads,
  disabled,
}: {
  uploads: ReturnType<typeof useAttachmentUploads>;
  disabled: boolean;
}) {
  const hintId = useId();
  const labels = {
    queued: 'Aguardando upload',
    uploading: 'Enviando…',
    ready: 'Pronto',
    failed: 'Falhou',
    canceling: 'Cancelando…',
  };
  return (
    <fieldset className="attachment-picker" disabled={disabled}>
      <legend>Anexos da mensagem</legend>
      <label className="form-stack">
        <span>Selecionar arquivos</span>
        <input
          type="file"
          multiple
          accept={ATTACHMENT_ACCEPT}
          aria-describedby={hintId}
          onChange={(event) => {
            if (event.target.files) uploads.add(event.target.files);
            event.target.value = '';
          }}
        />
      </label>
      <p id={hintId} className="field-hint">
        PNG, JPEG, WebP, PDF, TXT e LOG. Até 5 arquivos, 10 MiB por arquivo e 25 MiB por mensagem.
        Arquivos não registrados expiram em 24 horas.
      </p>
      {uploads.error ? (
        <p role="alert" className="callout">
          {uploads.error}
        </p>
      ) : null}
      <ul className="attachment-list" aria-label="Arquivos selecionados">
        {uploads.items.map((item) => (
          <li key={item.key}>
            <div>
              <strong className="attachment-name">{item.file.name}</strong>
              <span className="field-hint">
                {formatAttachmentSize(item.file.size)} ·{' '}
                <span role="status">{labels[item.status]}</span>
              </span>
              {item.error ? <p role="alert">{item.error}</p> : null}
            </div>
            <div className="attachment-actions">
              {item.status === 'failed' && !item.attachment ? (
                <button
                  type="button"
                  className="button-secondary"
                  onClick={() => uploads.retry(item.key)}
                >
                  Tentar novamente
                </button>
              ) : null}
              <button
                type="button"
                className="button-secondary"
                disabled={item.status === 'canceling'}
                onClick={() => {
                  void uploads.remove(item.key);
                }}
                aria-label={`Remover ${item.file.name}`}
              >
                Remover
              </button>
            </div>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

function AttachmentDownload({
  item,
  ticketId,
  workspaceId,
}: {
  item: AttachmentItem;
  ticketId: string;
  workspaceId: string;
}) {
  const mutation = useMutation({
    mutationKey: ['ticket-operation', workspaceId, ticketId, 'download'],
    mutationFn: () => attachmentDownload(ticketId, workspaceId, item.id),
    onSuccess: ({ url }) => {
      const target = new URL(url);
      if (!['http:', 'https:'].includes(target.protocol))
        throw new Error('Endereço de download inválido.');
      const link = document.createElement('a');
      link.href = target.toString();
      link.download = item.name;
      link.rel = 'noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
    },
    gcTime: 0,
  });
  return (
    <li>
      <div>
        <strong className="attachment-name">{item.name}</strong>
        <span className="field-hint">
          {formatAttachmentSize(item.size)} · {item.mimeType}
        </span>
        {mutation.isError ? <p role="alert">{mutation.error.message}</p> : null}
      </div>
      <button
        type="button"
        className="button-secondary"
        disabled={mutation.isPending}
        onClick={() => mutation.mutate()}
        aria-label={`Baixar ${item.name}`}
      >
        {mutation.isPending ? 'Preparando…' : 'Baixar'}
      </button>
    </li>
  );
}
export function AttachmentItems({
  items,
  ticketId,
  workspaceId,
}: {
  items: AttachmentItem[];
  ticketId: string;
  workspaceId: string;
}) {
  if (!items.length) return null;
  return (
    <ul className="attachment-list" aria-label="Anexos registrados">
      {items.map((item) => (
        <AttachmentDownload
          key={item.id}
          item={item}
          ticketId={ticketId}
          workspaceId={workspaceId}
        />
      ))}
    </ul>
  );
}
export function TicketAttachments({
  ticketId,
  workspaceId,
}: {
  ticketId: string;
  workspaceId: string;
}) {
  const query = useInfiniteQuery({
    queryKey: ['workspace-scoped', workspaceId, 'tickets', ticketId, 'attachments'],
    queryFn: ({ pageParam, signal }) => listAttachments(ticketId, workspaceId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => (page.pagination.hasMore ? page.pagination.before : undefined),
  });
  const items = [
    ...new Map(
      (query.data?.pages.flatMap((page) => page.items) ?? []).map((x) => [x.id, x]),
    ).values(),
  ];
  return (
    <section className="subpanel" aria-label="Arquivos do chamado">
      <h2>Arquivos do chamado</h2>
      {query.isPending ? <p role="status">Carregando arquivos…</p> : null}
      {query.isError ? (
        <p role="alert">
          Não foi possível carregar os anexos.{' '}
          <button
            type="button"
            className="button-secondary"
            onClick={() => {
              void query.refetch();
            }}
          >
            Tentar novamente
          </button>
        </p>
      ) : null}
      {!query.isPending && !query.isError && !items.length ? (
        <p>Nenhum arquivo registrado.</p>
      ) : null}
      {items.map((item) => (
        <div key={item.id} className="ticket-file-group">
          <p className="field-hint">
            {item.kind === 'INTERNAL_NOTE' ? 'Nota interna' : 'Conversa pública'}
          </p>
          <AttachmentItems items={[item]} ticketId={ticketId} workspaceId={workspaceId} />
        </div>
      ))}
      {query.hasNextPage ? (
        <button
          type="button"
          className="button-secondary"
          disabled={query.isFetchingNextPage}
          onClick={() => {
            void query.fetchNextPage();
          }}
        >
          Carregar mais arquivos
        </button>
      ) : null}
    </section>
  );
}
