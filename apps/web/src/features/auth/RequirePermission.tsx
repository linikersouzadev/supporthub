import type { PropsWithChildren } from 'react';
import { useSession } from './useSession.js';

export function RequirePermission({ permission, children }: PropsWithChildren<{ permission: string }>) {
  const session = useSession();
  if (!session.data?.permissions.includes(permission)) {
    return (
      <section className="panel">
        <h1>Acesso restrito</h1>
        <p>Seu perfil não possui permissão para acessar esta área.</p>
      </section>
    );
  }
  return children;
}
