import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createOrganization } from './clients.api.js';

export function ClientCreatePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const mutation = useMutation({
    mutationFn: () => createOrganization({ name, notes: notes.trim() || null }),
    onSuccess: async (organization) => {
      await queryClient.invalidateQueries({ queryKey: ['workspace-scoped', 'clients'] });
      await navigate(`/clients/${organization.id}`, { replace: true });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    mutation.mutate();
  }

  return (
    <section className="panel narrow-panel">
      <p className="eyebrow">Clientes</p>
      <h1>Cadastrar cliente</h1>
      <p className="lead compact">Registre apenas os dados necessários para identificar o cliente na operação de suporte.</p>
      <form className="form-stack subpanel" onSubmit={submit}>
        <label><span>Nome</span><input value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={160} required autoFocus /></label>
        <label><span>Observações</span><textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={4000} rows={5} /></label>
        {mutation.isError ? <div className="callout" role="alert">{mutation.error instanceof Error ? mutation.error.message : 'Não foi possível cadastrar o cliente.'}</div> : null}
        <div className="form-actions">
          <Link className="button-secondary link-button" to="/clients">Cancelar</Link>
          <button className="sh-button" type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Salvando…' : 'Cadastrar cliente'}</button>
        </div>
      </form>
    </section>
  );
}
