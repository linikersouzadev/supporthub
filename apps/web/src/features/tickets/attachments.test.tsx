import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageComposer } from './TicketConversation.js';
import { AttachmentPicker, TicketAttachments } from './TicketAttachments.js';
import { useAttachmentUploads } from './useAttachmentUploads.js';
import type { Ticket } from './tickets.api.js';
import type { UploadedAttachment } from './attachments.api.js';
import {
  uploadAttachment,
  cancelAttachment,
  listAttachments,
  attachmentDownload,
} from './attachments.api.js';
vi.mock('./attachments.api.js', () => ({
  uploadAttachment: vi.fn(),
  cancelAttachment: vi.fn(),
  listAttachments: vi.fn(),
  attachmentDownload: vi.fn(),
}));

const ticket: Ticket = {
  id: 't1',
  workspaceId: 'w1',
  number: 1,
  organizationId: 'o1',
  projectId: null,
  contactId: null,
  createdByUserId: 'u1',
  assignedToUserId: 'u1',
  subject: 'Anexos',
  description: 'Descrição',
  type: 'ERROR',
  priority: 'HIGH',
  channel: 'EMAIL',
  status: 'IN_PROGRESS',
  version: 1,
  createdAt: '2026-09-24T12:00:00Z',
  updatedAt: '2026-09-24T12:00:00Z',
  firstResponseAt: null,
  resolvedAt: null,
  closedAt: null,
  lastReopenedAt: null,
  reopenCount: 0,
  resolutionSummary: null,
  resolutionCause: null,
  organization: { id: 'o1', name: 'Cliente', status: 'ACTIVE' },
  project: null,
  contact: null,
  assignedTo: { id: 'u1', name: 'Suporte', email: 'support@example.test' },
  createdBy: { id: 'u1', name: 'Suporte' },
};
const permissions = [
  'tickets.notes.create',
  'tickets.messages.create',
  'tickets.attachments.create',
];
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
function ready(
  id: string,
  name = 'evidence.txt',
): { attachment: UploadedAttachment; replayed: boolean } {
  return {
    attachment: {
      id,
      name,
      mimeType: 'text/plain',
      size: 4,
      kind: 'INTERNAL_NOTE',
      state: 'READY',
      attachedAt: null,
      expiresAt: '2026-09-25T12:00:00Z',
    },
    replayed: false,
  };
}
function mount(node: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return { ...render(<QueryClientProvider client={client}>{node}</QueryClientProvider>), client };
}
function Harness() {
  const uploads = useAttachmentUploads('t1', 'w1', 'INTERNAL_NOTE');
  return <AttachmentPicker uploads={uploads} disabled={false} />;
}
beforeEach(() => {
  vi.mocked(cancelAttachment).mockResolvedValue(undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe('Block 06 attachment UI', () => {
  it('limits uploads to two, locks the kind and retries a failed send with identical attachment IDs', async () => {
    const pending = [
      deferred<ReturnType<typeof ready>>(),
      deferred<ReturnType<typeof ready>>(),
      deferred<ReturnType<typeof ready>>(),
    ];
    let calls = 0;
    vi.mocked(uploadAttachment).mockImplementation(() => pending[calls++]!.promise);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        json({ error: { code: 'INTERNAL_ERROR', message: 'Falha temporária' } }, 500),
      )
      .mockResolvedValueOnce(json({ replayed: false }));
    vi.stubGlobal('fetch', fetchMock);
    const { unmount } = mount(
      <MessageComposer
        ticket={ticket}
        permissions={permissions}
        onChanged={async () => undefined}
      />,
    );
    fireEvent.change(screen.getByLabelText('Conteúdo da mensagem'), {
      target: { value: 'Evidência preservada.' },
    });
    fireEvent.change(screen.getByLabelText('Selecionar arquivos'), {
      target: {
        files: ['a', 'b', 'c'].map((x) => new File(['test'], `${x}.txt`, { type: 'text/plain' })),
      },
    });
    await waitFor(() => expect(uploadAttachment).toHaveBeenCalledTimes(2));
    expect((screen.getByLabelText('Modalidade') as HTMLSelectElement).disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Adicionar nota interna' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    await act(async () => pending[0]!.resolve(ready('a1')));
    await waitFor(() => expect(uploadAttachment).toHaveBeenCalledTimes(3));
    await act(async () => {
      pending[1]!.resolve(ready('a2'));
      pending[2]!.resolve(ready('a3'));
    });
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Adicionar nota interna' }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar nota interna' }));
    await screen.findByText(/Falha temporária/);
    expect(screen.getAllByText('Pronto')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar nota interna' }));
    await screen.findByText('Registro salvo.');
    const first = JSON.parse(fetchMock.mock.calls[0]![1].body);
    const retry = JSON.parse(fetchMock.mock.calls[1]![1].body);
    expect(first).toEqual(retry);
    expect(first.attachmentIds).toEqual(['a1', 'a2', 'a3']);
    unmount();
    expect(cancelAttachment).not.toHaveBeenCalled();
  });
  it('rejects invalid selections before any request', () => {
    mount(<Harness />);
    const input = screen.getByLabelText('Selecionar arquivos');
    fireEvent.change(input, { target: { files: [new File(['code'], 'unsafe.html')] } });
    expect(screen.getByRole('alert').textContent).toContain('Formato');
    fireEvent.change(input, {
      target: { files: Array.from({ length: 6 }, () => new File(['x'], 'test.txt')) },
    });
    expect(screen.getByRole('alert').textContent).toContain('5 arquivos');
    const large = new File(['x'], 'large.txt');
    Object.defineProperty(large, 'size', { value: 10 * 1024 * 1024 + 1 });
    fireEvent.change(input, { target: { files: [large] } });
    expect(screen.getByRole('alert').textContent).toContain('10 MiB');
    expect(uploadAttachment).not.toHaveBeenCalled();
  });
  it('aborts on unmount and cancels a late upload response instead of retaining it in another context', async () => {
    const pending = deferred<ReturnType<typeof ready>>();
    vi.mocked(uploadAttachment).mockReturnValue(pending.promise);
    vi.mocked(cancelAttachment).mockResolvedValue(undefined);
    const { unmount } = mount(<Harness />);
    fireEvent.change(screen.getByLabelText('Selecionar arquivos'), {
      target: { files: [new File(['x'], 'old.txt')] },
    });
    await waitFor(() => expect(uploadAttachment).toHaveBeenCalledOnce());
    const signal = vi.mocked(uploadAttachment).mock.calls[0]![5];
    unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => pending.resolve(ready('old')));
    expect(cancelAttachment).toHaveBeenCalledWith('t1', 'w1', 'old');
  });
  it('shows files to read-only users and requests a signed URL only on download', async () => {
    vi.mocked(listAttachments).mockResolvedValue({
      items: [{ ...ready('a1').attachment, kind: 'INTERNAL_NOTE', messageId: 'm1' }],
      pagination: { hasMore: false, before: null },
    });
    vi.mocked(attachmentDownload).mockResolvedValue({
      url: 'https://storage.example.test/private?signature=temporary',
      expiresAt: '2026-09-24T12:01:00Z',
    });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const { client } = mount(
      <>
        <MessageComposer ticket={ticket} permissions={[]} onChanged={async () => undefined} />
        <TicketAttachments workspaceId="w1" ticketId="t1" />
      </>,
    );
    await screen.findByText('evidence.txt');
    expect(screen.queryByLabelText('Selecionar arquivos')).toBeNull();
    expect(attachmentDownload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Baixar evidence.txt' }));
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(attachmentDownload).toHaveBeenCalledWith('t1', 'w1', 'a1');
    expect(
      JSON.stringify(
        client
          .getQueryCache()
          .getAll()
          .map((x) => x.state.data),
      ),
    ).not.toContain('signature=temporary');
  });
});
