import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../../app/layout/AppShell.js';
import { sessionQueryKey } from '../auth/useSession.js';
import type { SessionResponse } from '../auth/auth.types.js';
import { TicketDetailPage } from './TicketDetailPage.js';

const workspaces = [
  { id: 'w1', name: 'Workspace A', slug: 'a', role: 'SUPPORT' as const },
  { id: 'w2', name: 'Workspace B', slug: 'b', role: 'SUPPORT' as const },
];
const session: SessionResponse = {
  user: { id: 'u1', name: 'Suporte', email: 'support@example.test' },
  workspaces,
  activeWorkspace: workspaces[0]!,
  role: 'SUPPORT',
  permissions: [
    'tickets.read',
    'tickets.notes.read',
    'tickets.notes.create',
    'tickets.attachments.create',
  ],
};
const ticket = {
  id: 't1',
  workspaceId: 'w1',
  number: 1,
  organizationId: 'o1',
  projectId: null,
  contactId: null,
  subject: 'Chamado do Workspace A',
  description: 'Descrição A',
  type: 'QUESTION',
  status: 'NEW',
  priority: null,
  channel: 'EMAIL',
  createdAt: '2026-09-16T12:00:00Z',
  updatedAt: '2026-09-16T12:00:00Z',
  createdBy: { id: 'u1', name: 'Suporte' },
  organization: { id: 'o1', name: 'Cliente A' },
  assignedTo: null,
  assignedToUserId: null,
  version: 0,
  reopenCount: 0,
};
const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData(sessionQueryKey, session);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/tickets/t1']}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/tickets/:ticketId" element={<TicketDetailPage />} />
            <Route path="/" element={<p>Novo contexto carregado.</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Prompt 05 workspace changes during conversation', () => {
  it('cancels old reads, clears drafts and ignores a late timeline response', async () => {
    let finishTimeline!: (value: Response) => void;
    let finishSwitch!: (value: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/timeline'))
          return new Promise<Response>((resolve) => {
            finishTimeline = resolve;
          });
        if (url.endsWith('/auth/select-workspace'))
          return new Promise<Response>((resolve) => {
            finishSwitch = resolve;
          });
        if (url.endsWith('/auth/session')) return Promise.resolve(json(session));
        if (url.endsWith('/tickets/t1')) return Promise.resolve(json(ticket));
        return Promise.resolve(json({ items: [] }));
      }),
    );
    const client = mount();
    await screen.findByRole('heading', { name: ticket.subject });
    fireEvent.change(screen.getByLabelText('Conteúdo da mensagem'), {
      target: { value: 'Rascunho confidencial A.' },
    });
    await waitFor(() => expect(finishTimeline).toBeTypeOf('function'));
    fireEvent.change(screen.getByLabelText('Workspace ativo'), { target: { value: 'w2' } });
    await screen.findByText('Atualizando sessão…');
    expect(screen.queryByLabelText('Conteúdo da mensagem')).toBeNull();
    await waitFor(() => expect(finishSwitch).toBeTypeOf('function'));
    await act(async () => {
      finishSwitch(json({ ...session, activeWorkspace: workspaces[1] }));
    });
    await screen.findByText('Novo contexto carregado.');
    await act(async () => {
      finishTimeline(
        json({
          items: [{ id: 'late', sequence: 1, message: { content: 'Histórico confidencial A.' } }],
          pagination: { hasMore: false, before: null },
        }),
      );
    });
    expect(screen.queryByText('Histórico confidencial A.')).toBeNull();
    expect(screen.queryByText('Rascunho confidencial A.')).toBeNull();
    expect(client.getQueriesData({ queryKey: ['workspace-scoped', 'w1'] })).toEqual([]);
    expect((screen.getByLabelText('Workspace ativo') as HTMLSelectElement).value).toBe('w2');
  });

  it('prevents a workspace switch or logout while a ticket mutation is pending', async () => {
    let finishMessage!: (value: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/messages'))
          return new Promise<Response>((resolve) => {
            finishMessage = resolve;
          });
        if (url.includes('/timeline'))
          return Promise.resolve(json({ items: [], pagination: { hasMore: false, before: null } }));
        if (url.endsWith('/auth/session')) return Promise.resolve(json(session));
        if (url.endsWith('/tickets/t1')) return Promise.resolve(json(ticket));
        return Promise.resolve(json({ items: [] }));
      }),
    );
    mount();
    await screen.findByRole('heading', { name: ticket.subject });
    fireEvent.change(screen.getByLabelText('Conteúdo da mensagem'), {
      target: { value: 'Registro pendente.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar nota interna' }));
    await waitFor(() => expect(finishMessage).toBeTypeOf('function'));
    expect((screen.getByLabelText('Workspace ativo') as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Sair' }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => {
      finishMessage(json({ replayed: false }));
    });
    await screen.findByText('Registro salvo.');
    await waitFor(() =>
      expect((screen.getByLabelText('Workspace ativo') as HTMLSelectElement).disabled).toBe(false),
    );
  });
  it('keeps workspace switch and logout disabled until an upload finishes', async () => {
    let finishUpload!: (value: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, options?: RequestInit) => {
        const url = String(input);
        if (url.includes('/attachments?') && options?.method === 'POST')
          return new Promise<Response>((resolve) => {
            finishUpload = resolve;
          });
        if (url.includes('/attachments/') && options?.method === 'DELETE')
          return Promise.resolve(new Response(null, { status: 204 }));
        if (url.includes('/timeline'))
          return Promise.resolve(json({ items: [], pagination: { hasMore: false, before: null } }));
        if (url.endsWith('/auth/session')) return Promise.resolve(json(session));
        if (url.endsWith('/tickets/t1')) return Promise.resolve(json(ticket));
        return Promise.resolve(json({ items: [] }));
      }),
    );
    mount();
    await screen.findByRole('heading', { name: ticket.subject });
    fireEvent.change(screen.getByLabelText('Selecionar arquivos'), {
      target: { files: [new File(['evidence'], 'context.txt', { type: 'text/plain' })] },
    });
    await waitFor(() => expect(finishUpload).toBeTypeOf('function'));
    expect((screen.getByLabelText('Workspace ativo') as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Sair' }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => {
      finishUpload(
        json({
          attachment: {
            id: 'a1',
            name: 'context.txt',
            size: 8,
            mimeType: 'text/plain',
            kind: 'INTERNAL_NOTE',
            state: 'READY',
            attachedAt: null,
            expiresAt: '2026-09-25T12:00:00Z',
          },
          replayed: false,
        }),
      );
    });
    await screen.findByText('Pronto');
    await waitFor(() =>
      expect((screen.getByLabelText('Workspace ativo') as HTMLSelectElement).disabled).toBe(false),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remover context.txt' }));
    await waitFor(() => expect(screen.queryByText('context.txt')).toBeNull());
  });
});
