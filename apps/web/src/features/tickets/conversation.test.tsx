import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MessageComposer, TicketTimeline } from './TicketConversation.js';
import { TicketWorkflow } from './TicketWorkflow.js';
import type { Ticket } from './tickets.api.js';

const ticket: Ticket = {
  id: 't1',
  workspaceId: 'w1',
  number: 1,
  organizationId: 'o1',
  projectId: null,
  contactId: null,
  createdByUserId: 'u1',
  assignedToUserId: 'u1',
  subject: 'Teste do atendimento',
  description: 'Descrição inicial',
  type: 'ERROR',
  priority: 'HIGH',
  channel: 'EMAIL',
  status: 'IN_PROGRESS',
  createdAt: '2026-09-16T12:00:00Z',
  updatedAt: '2026-09-16T12:00:00Z',
  version: 3,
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
  'tickets.messages.create',
  'tickets.notes.create',
  'tickets.customer_messages.create',
];
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
function wrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Prompt 05 conversation UI', () => {
  it('defaults to an internal note and preserves the payload and idempotency key after a failed send', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        response({ error: { code: 'INTERNAL_ERROR', message: 'Falha temporária.' } }, 500),
      )
      .mockResolvedValueOnce(response({ replayed: false }));
    vi.stubGlobal('fetch', fetch);
    render(
      <MessageComposer
        ticket={ticket}
        permissions={permissions}
        onChanged={async () => undefined}
      />,
      { wrapper: wrapper() },
    );
    expect((screen.getByLabelText('Modalidade') as HTMLSelectElement).value).toBe('INTERNAL_NOTE');
    fireEvent.change(screen.getByLabelText('Conteúdo da mensagem'), {
      target: { value: 'Nota que precisa ser preservada.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar nota interna' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect((screen.getByLabelText('Conteúdo da mensagem') as HTMLTextAreaElement).value).toBe(
      'Nota que precisa ser preservada.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar nota interna' }));
    await screen.findByText('Registro salvo.');
    const first = JSON.parse(fetch.mock.calls[0]![1].body);
    const retry = JSON.parse(fetch.mock.calls[1]![1].body);
    expect(first).toEqual(retry);
    expect(first.kind).toBe('INTERNAL_NOTE');
    expect(new Headers(fetch.mock.calls[0]![1].headers).get('x-workspace-id')).toBe('w1');
    expect((screen.getByLabelText('Conteúdo da mensagem') as HTMLTextAreaElement).value).toBe('');
  });

  it('does not erase text typed while an earlier message is pending', async () => {
    let finish!: (value: Response) => void;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve;
          }),
      ),
    );
    render(
      <MessageComposer
        ticket={ticket}
        permissions={permissions}
        onChanged={async () => undefined}
      />,
      { wrapper: wrapper() },
    );
    fireEvent.change(screen.getByLabelText('Conteúdo da mensagem'), {
      target: { value: 'Primeiro registro.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar nota interna' }));
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    fireEvent.change(screen.getByLabelText('Conteúdo da mensagem'), {
      target: { value: 'Nova mensagem ainda em edição.' },
    });
    await act(async () => {
      finish(response({ replayed: false }));
    });
    await screen.findByText('Registro salvo.');
    expect((screen.getByLabelText('Conteúdo da mensagem') as HTMLTextAreaElement).value).toBe(
      'Nova mensagem ainda em edição.',
    );
  });

  it('generates a new key for an edited payload and gives public records an honest label', async () => {
    const fetch = vi.fn().mockResolvedValue(response({ error: { message: 'Sem conexão.' } }, 500));
    vi.stubGlobal('fetch', fetch);
    render(
      <MessageComposer
        ticket={ticket}
        permissions={permissions}
        onChanged={async () => undefined}
      />,
      { wrapper: wrapper() },
    );
    fireEvent.change(screen.getByLabelText('Modalidade'), { target: { value: 'PUBLIC_REPLY' } });
    expect(screen.getByText(/ainda não envia ao canal externo/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Conteúdo da mensagem'), {
      target: { value: 'Resposta inicial.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar resposta' }));
    await screen.findByRole('alert');
    fireEvent.change(screen.getByLabelText('Conteúdo da mensagem'), {
      target: { value: 'Resposta corrigida.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar resposta' }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetch.mock.calls[0]![1].body).clientMessageId).not.toBe(
      JSON.parse(fetch.mock.calls[1]![1].body).clientMessageId,
    );
  });

  it('keeps a resolution draft after a version conflict without automatically submitting again', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        response(
          { error: { code: 'TICKET_VERSION_CONFLICT', message: 'O chamado foi atualizado.' } },
          409,
        ),
      );
    vi.stubGlobal('fetch', fetch);
    const refresh = vi.fn(async () => undefined);
    const { rerender } = render(
      <TicketWorkflow ticket={ticket} role="SUPPORT" onChanged={refresh} />,
      { wrapper: wrapper() },
    );
    fireEvent.change(screen.getByLabelText('Ação de atendimento'), {
      target: { value: 'resolve' },
    });
    fireEvent.change(screen.getByLabelText('Resumo da resolução'), {
      target: { value: 'Resumo que não deve desaparecer.' },
    });
    fireEvent.change(screen.getByLabelText('Causa da resolução *'), {
      target: { value: 'CONFIGURATION' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Resolver chamado' }));
    await screen.findByRole('alert');
    expect(refresh).toHaveBeenCalledOnce();
    rerender(
      <TicketWorkflow ticket={{ ...ticket, version: 4 }} role="SUPPORT" onChanged={refresh} />,
    );
    expect((screen.getByLabelText('Resumo da resolução') as HTMLTextAreaElement).value).toBe(
      'Resumo que não deve desaparecer.',
    );
    expect(fetch).toHaveBeenCalledOnce();
    expect(JSON.parse(fetch.mock.calls[0]![1].body).expectedVersion).toBe(3);
  });

  it('renders messages as literal text and identifies incoming records and legacy provenance', async () => {
    const common = {
      occurredAt: ticket.createdAt,
      recordedAt: ticket.createdAt,
      actor: { id: 'u1', name: 'Suporte' },
      payload: { schemaVersion: 1, origin: 'LIVE' },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        response({
          items: [
            {
              ...common,
              id: 'e1',
              sequence: 1,
              type: 'MESSAGE_CREATED',
              message: {
                id: 'm1',
                kind: 'INTERNAL_NOTE',
                content: '<img src=x onerror=alert(1)>',
                createdAt: ticket.createdAt,
                recordedBy: { id: 'u1', name: 'Suporte' },
                contact: null,
              },
            },
            {
              ...common,
              id: 'e2',
              sequence: 2,
              type: 'MESSAGE_CREATED',
              message: {
                id: 'm2',
                kind: 'CUSTOMER_MESSAGE',
                content: 'Retorno externo',
                createdAt: ticket.createdAt,
                recordedBy: { id: 'u1', name: 'Suporte' },
                contact: { id: 'c1', name: 'Contato Cliente' },
              },
            },
            {
              ...common,
              id: 'e3',
              sequence: 3,
              type: 'TICKET_CREATED',
              message: null,
              payload: {
                schemaVersion: 1,
                origin: 'LEGACY_AUDIT',
                after: { subject: 'Chamado legado' },
              },
            },
          ],
          pagination: { hasMore: false, before: null },
        }),
      ),
    );
    const { container } = render(<TicketTimeline ticketId="t1" workspaceId="w1" />, {
      wrapper: wrapper(),
    });
    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('Contato Cliente · registrado por Suporte')).toBeTruthy();
    expect(screen.getByText(/Importado da auditoria do Bloco 4/)).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('hides analyst mutations and blocks new interactions in a closed ticket', () => {
    const { rerender } = render(
      <MessageComposer ticket={ticket} permissions={[]} onChanged={async () => undefined} />,
      { wrapper: wrapper() },
    );
    expect(screen.queryByRole('button', { name: 'Adicionar nota interna' })).toBeNull();
    rerender(
      <MessageComposer
        ticket={{ ...ticket, status: 'CLOSED' }}
        permissions={permissions}
        onChanged={async () => undefined}
      />,
    );
    expect(
      (screen.getByRole('button', { name: 'Adicionar nota interna' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('only offers administrative reopening for a closed ticket', () => {
    const closed = { ...ticket, status: 'CLOSED' as const };
    const { rerender } = render(
      <TicketWorkflow ticket={closed} role="SUPPORT" onChanged={async () => undefined} />,
      { wrapper: wrapper() },
    );
    expect(screen.queryByRole('button', { name: 'Reabrir chamado' })).toBeNull();
    rerender(<TicketWorkflow ticket={closed} role="MANAGER" onChanged={async () => undefined} />);
    expect(screen.getByRole('button', { name: 'Reabrir chamado' })).toBeTruthy();
    expect(screen.getByLabelText('Motivo da alteração')).toBeTruthy();
  });
});
