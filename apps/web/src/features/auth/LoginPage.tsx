import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../shared/api/http.js';
import { login } from './auth.api.js';
import { sessionQueryKey } from './useSession.js';

function safeReturnTo(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return '/';
  return value;
}

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () => login(email, password),
    onSuccess: async (session) => {
      queryClient.setQueryData(sessionQueryKey, session);
      await navigate(safeReturnTo(searchParams.get('returnTo')), { replace: true });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    mutation.mutate();
  }

  const message =
    mutation.error instanceof ApiError
      ? mutation.error.code === 'RATE_LIMITED'
        ? 'Muitas tentativas. Aguarde um pouco e tente novamente.'
        : mutation.error.message
      : mutation.isError
        ? 'Não foi possível entrar. Tente novamente.'
        : null;

  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="login-title">
        <p className="eyebrow">SupportHub</p>
        <h1 id="login-title">Entrar</h1>
        <p className="lead compact">Acesse a operação interna de suporte.</p>
        <form className="form-stack" onSubmit={submit}>
          <label>
            <span>E-mail</span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              disabled={mutation.isPending}
            />
          </label>
          <label>
            <span>Senha</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              disabled={mutation.isPending}
            />
          </label>
          {message ? <div className="callout" role="alert">{message}</div> : null}
          <button className="sh-button" type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
        <p className="helper-text">Convites são ativados pela página específica enviada pelo administrador.</p>
        <Link className="text-link" to="/activate">Tenho um convite</Link>
      </section>
    </main>
  );
}
