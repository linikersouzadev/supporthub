import { useQuery } from '@tanstack/react-query';
import { Button } from '@supporthub/ui';
import { getApiHealth } from '../../shared/api/http.js';

export function TechnicalHomePage() {
  const health = useQuery({
    queryKey: ['api-health'],
    queryFn: ({ signal }) => getApiHealth(signal),
    staleTime: 15_000,
  });

  const statusLabel = health.isPending ? 'Verificando…' : health.isSuccess ? 'Online' : 'Offline';
  const statusClass = health.isPending ? 'pending' : health.isSuccess ? 'online' : 'offline';

  return (
    <main className="foundation-shell">
      <section className="foundation-card" aria-labelledby="supporthub-title">
        <p className="eyebrow">Fundação técnica · Bloco 1</p>
        <h1 id="supporthub-title">SupportHub</h1>
        <p className="lead">
          A base está pronta para receber identidade, workspace, RBAC e os módulos de negócio nas
          próximas etapas.
        </p>

        <dl className="status-list">
          <div>
            <dt>Frontend</dt>
            <dd>
              <span className="status-dot online" aria-hidden="true" /> Online
            </dd>
          </div>
          <div>
            <dt>API</dt>
            <dd>
              <span className={`status-dot ${statusClass}`} aria-hidden="true" />
              <span role="status" aria-live="polite">
                {statusLabel}
              </span>
            </dd>
          </div>
        </dl>

        {health.isError ? (
          <div className="callout" role="alert">
            Não foi possível alcançar a API. Confirme se o backend está rodando em{' '}
            <code>{import.meta.env.VITE_API_URL || 'http://localhost:3333'}</code>.
          </div>
        ) : null}

        <Button onClick={() => void health.refetch()} disabled={health.isFetching}>
          {health.isFetching ? 'Verificando…' : 'Verificar novamente'}
        </Button>
      </section>
    </main>
  );
}
