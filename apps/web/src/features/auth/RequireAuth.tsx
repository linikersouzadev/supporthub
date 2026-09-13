import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ApiError } from '../../shared/api/http.js';
import { useSession } from './useSession.js';

export function RequireAuth() {
  const session = useSession();
  const location = useLocation();

  if (session.isPending) {
    return <main className="center-state" aria-live="polite">Carregando sessão…</main>;
  }

  if (session.isError) {
    if (session.error instanceof ApiError && session.error.status === 401) {
      const returnTo = `${location.pathname}${location.search}`;
      return <Navigate to={`/login?returnTo=${encodeURIComponent(returnTo)}`} replace />;
    }
    return <main className="center-state error-text">Não foi possível validar sua sessão.</main>;
  }

  return <Outlet />;
}
