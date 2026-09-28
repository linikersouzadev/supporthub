import { ATTACHMENT_LIMITS, attachmentInputError } from '@supporthub/domain';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../shared/api/http.js';
import { cancelAttachment, uploadAttachment, type UploadedAttachment } from './attachments.api.js';
import type { MessageKind } from './conversation.api.js';

export interface UploadItem {
  key: string;
  clientUploadId: string;
  file: File;
  status: 'queued' | 'uploading' | 'ready' | 'failed' | 'canceling';
  error?: string;
  attachment?: UploadedAttachment;
  newKeyOnRetry?: boolean;
}

/** This hook is mounted under the workspace/ticket key in TicketDetailPage. */
export function useAttachmentUploads(ticketId: string, workspaceId: string, kind: MessageKind) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [error, setError] = useState('');
  const current = useRef<UploadItem[]>([]);
  const alive = useRef(true);
  const active = useRef(new Map<string, AbortController>());
  const set = (next: UploadItem[]) => {
    current.current = next;
    if (alive.current) setItems(next);
  };
  const update = (key: string, values: Partial<UploadItem>) =>
    set(current.current.map((x) => (x.key === key ? { ...x, ...values } : x)));
  const mutation = useMutation({
    mutationKey: ['ticket-operation', workspaceId, ticketId, 'upload'],
    mutationFn: ({ item, signal }: { item: UploadItem; signal: AbortSignal }) =>
      uploadAttachment(ticketId, workspaceId, kind, item.clientUploadId, item.file, signal),
  });
  const cancellation = useMutation({
    mutationKey: ['ticket-operation', workspaceId, ticketId, 'cancel-upload'],
    mutationFn: (id: string) => cancelAttachment(ticketId, workspaceId, id),
  });
  const mutate = mutation.mutateAsync;

  useEffect(() => {
    alive.current = true;
    const controllers = active.current;
    return () => {
      alive.current = false;
      for (const controller of controllers.values()) controller.abort();
      controllers.clear();
      for (const item of current.current)
        if (item.attachment && item.attachment.state !== 'ATTACHED')
          void cancelAttachment(ticketId, workspaceId, item.attachment.id).catch(() => undefined);
    };
  }, [ticketId, workspaceId]);

  useEffect(() => {
    for (const item of current.current) {
      if (active.current.size >= ATTACHMENT_LIMITS.concurrentBrowserUploads) break;
      if (item.status !== 'queued' || active.current.has(item.key)) continue;
      const controller = new AbortController();
      active.current.set(item.key, controller);
      update(item.key, { status: 'uploading' });
      void mutate({ item, signal: controller.signal })
        .then(async ({ attachment }) => {
          if (!alive.current || !current.current.some((x) => x.key === item.key)) {
            if (attachment.state !== 'ATTACHED')
              await cancelAttachment(ticketId, workspaceId, attachment.id).catch(() => undefined);
            return;
          }
          if (attachment.state === 'ATTACHED') {
            update(item.key, {
              status: 'failed',
              error: 'Este arquivo já está no histórico. Remova-o desta seleção.',
              newKeyOnRetry: true,
            });
          } else update(item.key, { status: 'ready', attachment });
        })
        .catch((failure: unknown) => {
          if (alive.current && current.current.some((x) => x.key === item.key))
            update(item.key, {
              status: 'failed',
              error: failure instanceof Error ? failure.message : 'Upload não concluído.',
              newKeyOnRetry:
                failure instanceof ApiError &&
                !['UPLOAD_IN_PROGRESS'].includes(failure.code) &&
                failure.status !== 429,
            });
        })
        .finally(() => {
          active.current.delete(item.key);
          if (alive.current) set([...current.current]);
        });
    }
  });

  function add(files: FileList | File[]) {
    const chosen = Array.from(files);
    const all = [...current.current.map((x) => x.file), ...chosen];
    if (all.length > ATTACHMENT_LIMITS.messageFiles) {
      setError('Selecione no máximo 5 arquivos por mensagem.');
      return;
    }
    if (all.reduce((sum, file) => sum + file.size, 0) > ATTACHMENT_LIMITS.messageBytes) {
      setError('A soma dos anexos deve ser de até 25 MiB.');
      return;
    }
    for (const file of chosen) {
      const validation = attachmentInputError(file.name, file.size);
      if (validation) {
        setError(`${file.name}: ${validation}`);
        return;
      }
    }
    setError('');
    set([
      ...current.current,
      ...chosen.map((file): UploadItem => ({
        file,
        key: crypto.randomUUID(),
        clientUploadId: crypto.randomUUID(),
        status: 'queued',
      })),
    ]);
  }
  async function remove(key: string) {
    const item = current.current.find((x) => x.key === key);
    if (!item) return;
    active.current.get(key)?.abort();
    if (item.attachment) {
      update(key, { status: 'canceling' });
      try {
        await cancellation.mutateAsync(item.attachment.id);
      } catch (failure) {
        update(key, {
          status: 'failed',
          error: failure instanceof Error ? failure.message : 'Não foi possível cancelar.',
        });
        return;
      }
    }
    set(current.current.filter((x) => x.key !== key));
    setError('');
  }
  function retry(key: string) {
    const item = current.current.find((x) => x.key === key);
    if (!item || item.attachment) return;
    update(key, {
      status: 'queued',
      error: '',
      clientUploadId: item.newKeyOnRetry ? crypto.randomUUID() : item.clientUploadId,
    });
  }
  function committed(ids: string[]) {
    // Clear before unmount, so successful evidence is never sent to the cancellation endpoint.
    set(current.current.filter((x) => !x.attachment || !ids.includes(x.attachment.id)));
    setError('');
  }
  const ready = items.every((x) => x.status === 'ready');
  return {
    items,
    error,
    add,
    remove,
    retry,
    committed,
    ready,
    ids: items.flatMap((x) => (x.attachment ? [x.attachment.id] : [])),
  };
}
