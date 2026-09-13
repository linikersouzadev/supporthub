import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../shared/api/http.js';
import {
  acceptExistingUserInvitation,
  acceptNewUserInvitation,
  roleLabels,
  validateInvitation,
} from './auth.api.js';
import { sessionQueryKey, useSession } from './useSession.js';

export function ActivationPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const queryClient = useQueryClient();
  const session = useSession();

  const validation = useQuery({
    queryKey: ['invitation-validation', token],
    queryFn: ({ signal }) => validateInvitation(token, signal),
    enabled: token.length > 0,
    retry: false,
  });

  const acceptNew = useMutation({
    mutationFn: () => acceptNewUserInvitation(token, name, password),
  });
  const acceptExisting = useMutation({
    mutationFn: () => acceptExistingUserInvitation(token),
    onSuccess: (nextSession) => queryClient.setQueryData(sessionQueryKey, nextSession),
  });

  if (!token) {
    return <ActivationState title="Convite ausente" message="Abra o link completo fornecido pelo administrador." />;
  }
  if (validation.isPending) {
    return <main className="center-state">Validando convite…</main>;
  }
  if (validation.isError) {
    const error = validation.error instanceof ApiError ? validation.error : null;
    const message =
      error?.code === 'INVITATION_EXPIRED'
        ? 'Este convite expirou. Solicite um novo convite ao administrador.'
        : error?.code === 'INVITATION_ALREADY_USED'
          ? 'Este convite já foi utilizado.'
          : 'O convite é inválido ou foi revogado.';
    return <ActivationState title="Não foi possível ativar" message={message} />;
  }

  const invitation = validation.data;
  if (acceptNew.isSuccess || acceptExisting.isSuccess) {
    return (
      <ActivationState
        title="Convite aceito"
        message="Seu acesso ao Workspace foi ativado."
        action={<Link className="sh-button link-button" to={acceptExisting.isSuccess ? '/' : '/login'}>{acceptExisting.isSuccess ? 'Abrir SupportHub' : 'Fazer login'}</Link>}
      />
    );
  }

  if (invitation.existingUser) {
    const loggedIn = session.isSuccess;
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <p className="eyebrow">Convite para Workspace</p>
          <h1>{invitation.workspace.name}</h1>
          <p className="lead compact">Convite para {invitation.email} como {roleLabels[invitation.role]}.</p>
          {loggedIn ? (
            <>
              <p>Você já está autenticado. A API confirmará se a identidade da sessão corresponde ao e-mail do convite.</p>
              {acceptExisting.isError ? <div className="callout" role="alert">{acceptExisting.error instanceof Error ? acceptExisting.error.message : 'Falha ao aceitar convite.'}</div> : null}
              <button className="sh-button" onClick={() => acceptExisting.mutate()} disabled={acceptExisting.isPending}>
                {acceptExisting.isPending ? 'Aceitando…' : 'Aceitar convite'}
              </button>
            </>
          ) : (
            <>
              <p>Este e-mail já possui uma conta. Entre com essa conta para confirmar sua identidade antes de aceitar o convite.</p>
              <Link className="sh-button link-button" to={`/login?returnTo=${encodeURIComponent(`/activate?token=${token}`)}`}>Entrar para aceitar</Link>
            </>
          )}
        </section>
      </main>
    );
  }

  function submitNew(event: FormEvent) {
    event.preventDefault();
    if (password !== confirmPassword) return;
    acceptNew.mutate();
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <p className="eyebrow">Ativação de acesso</p>
        <h1>{invitation.workspace.name}</h1>
        <p className="lead compact">{invitation.email} · {roleLabels[invitation.role]}</p>
        <form className="form-stack" onSubmit={submitNew}>
          <label><span>Nome</span><input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={120} autoComplete="name" /></label>
          <label>
            <span>Senha</span>
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={10} maxLength={128} autoComplete="new-password" />
            <small>Use entre 10 e 128 caracteres.</small>
          </label>
          <label><span>Confirmar senha</span><input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required autoComplete="new-password" /></label>
          {password && confirmPassword && password !== confirmPassword ? <div className="callout" role="alert">As senhas não coincidem.</div> : null}
          {acceptNew.isError ? <div className="callout" role="alert">{acceptNew.error instanceof Error ? acceptNew.error.message : 'Falha ao ativar convite.'}</div> : null}
          <button className="sh-button" type="submit" disabled={acceptNew.isPending || password !== confirmPassword}>{acceptNew.isPending ? 'Ativando…' : 'Ativar conta'}</button>
        </form>
      </section>
    </main>
  );
}

function ActivationState({ title, message, action }: { title: string; message: string; action?: ReactNode }) {
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <p className="eyebrow">SupportHub</p>
        <h1>{title}</h1>
        <p className="lead compact">{message}</p>
        {action ?? <Link className="text-link" to="/login">Ir para login</Link>}
      </section>
    </main>
  );
}
