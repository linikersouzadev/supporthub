import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.js';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
});

describe('SupportHub authenticated shell', () => {
  it('renders the login screen', () => {
    window.history.replaceState({}, '', '/login');
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Entrar' })).toBeTruthy();
    expect(screen.getByLabelText('E-mail')).toBeTruthy();
    expect(screen.getByLabelText('Senha')).toBeTruthy();
  });

  it('redirects an unauthenticated protected route to login', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(
          { error: { code: 'AUTHENTICATION_REQUIRED', message: 'Autenticação necessária.' } },
          401,
        ),
      ),
    );
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeTruthy();
  });

  it('renders administration navigation for an authenticated administrator', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/auth/session')) {
          return Promise.resolve(
            jsonResponse({
              user: { id: 'u1', name: 'Admin Local', email: 'admin@example.com' },
              workspaces: [
                { id: 'w1', name: 'SupportHub Local', slug: 'supporthub-local', role: 'ADMIN' },
              ],
              activeWorkspace: { id: 'w1', name: 'SupportHub Local', slug: 'supporthub-local' },
              role: 'ADMIN',
              permissions: [
                'workspace.read',
                'workspace.manage',
                'members.read',
                'members.invite',
                'members.change_role',
                'members.disable',
                'audit.read',
                'clients.read',
                'clients.write',
                'clients.disable',
              ],
            }),
          );
        }
        return Promise.resolve(jsonResponse({ status: 'ok' }));
      }),
    );

    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Ambiente autenticado do SupportHub' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Clientes' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Usuários' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Auditoria' })).toBeTruthy();
  });

  it('renders the clients list for a workspace-scoped reader', async () => {
    window.history.replaceState({}, '', '/clients');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/auth/session')) {
          return Promise.resolve(
            jsonResponse({
              user: { id: 'u2', name: 'Analista Local', email: 'analyst@example.com' },
              workspaces: [
                { id: 'w1', name: 'SupportHub Local', slug: 'supporthub-local', role: 'ANALYST' },
              ],
              activeWorkspace: { id: 'w1', name: 'SupportHub Local', slug: 'supporthub-local' },
              role: 'ANALYST',
              permissions: ['workspace.read', 'clients.read'],
            }),
          );
        }
        if (url.includes('/organizations')) {
          return Promise.resolve(
            jsonResponse({
              items: [
                {
                  id: 'o1',
                  workspaceId: 'w1',
                  name: 'Construtora Exemplo',
                  notes: null,
                  status: 'ACTIVE',
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  projectCount: 2,
                  contactCount: 3,
                },
              ],
              pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
            }),
          );
        }
        return Promise.resolve(jsonResponse({ status: 'ok' }));
      }),
    );

    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Clientes' })).toBeTruthy();
    expect(await screen.findByText('Construtora Exemplo')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Cadastrar cliente' })).toBeNull();
  });

});
