import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <main className="foundation-shell">
      <section className="foundation-card">
        <p className="eyebrow">404</p>
        <h1>Página não encontrada</h1>
        <p className="lead">A rota solicitada ainda não existe no SupportHub.</p>
        <Link className="text-link" to="/">
          Voltar para o início
        </Link>
      </section>
    </main>
  );
}
