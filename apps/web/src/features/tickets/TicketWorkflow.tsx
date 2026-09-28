import {
  mayTransition,
  requiresResolutionCause,
  transitionNeedsReason,
  type Role,
  type WorkflowAction,
} from '@supporthub/domain';
import { useIsMutating, useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ApiError } from '../../shared/api/http.js';
import {
  executeWorkflow,
  resolutionCauseLabels,
  type ResolutionCause,
  type WorkflowRequest,
} from './conversation.api.js';
import type { Ticket, TicketStatus } from './tickets.api.js';

interface Choice {
  key: string;
  label: string;
  action: WorkflowAction;
  to: TicketStatus;
}
const choices: Choice[] = [
  { key: 'triage', label: 'Iniciar triagem', action: 'transition', to: 'TRIAGE' },
  { key: 'start', label: 'Iniciar atendimento', action: 'transition', to: 'IN_PROGRESS' },
  { key: 'wait', label: 'Aguardar cliente', action: 'transition', to: 'WAITING_CUSTOMER' },
  { key: 'resolve', label: 'Resolver chamado', action: 'resolve', to: 'RESOLVED' },
  { key: 'close', label: 'Fechar chamado', action: 'close', to: 'CLOSED' },
  { key: 'reopen', label: 'Reabrir chamado', action: 'reopen', to: 'TRIAGE' },
];

export function TicketWorkflow({
  ticket,
  role,
  onChanged,
}: {
  ticket: Ticket;
  role: Role;
  onChanged: () => Promise<void>;
}) {
  const ticketBusy =
    useIsMutating({ mutationKey: ['ticket-operation', ticket.workspaceId, ticket.id] }) > 0;
  const [selected, setSelected] = useState('');
  const [reason, setReason] = useState('');
  const [summary, setSummary] = useState('');
  const [cause, setCause] = useState<ResolutionCause | ''>('');
  const [success, setSuccess] = useState('');
  const available = choices
    .filter((choice) => mayTransition(role, ticket.status, choice.to, choice.action))
    .map((choice) => ({
      ...choice,
      label:
        ticket.status === 'ESCALATED'
          ? 'Recuperar para triagem'
          : ticket.status === 'WAITING_CUSTOMER' && choice.key === 'start'
            ? 'Retomar atendimento'
            : choice.label,
    }));
  const choice = available.find((item) => item.key === selected) ?? available[0];
  const needsReason = Boolean(
    choice && transitionNeedsReason(ticket.status, choice.to, choice.action),
  );
  const mutation = useMutation({
    mutationKey: ['ticket-operation', ticket.workspaceId, ticket.id],
    mutationFn: (input: WorkflowRequest) => executeWorkflow(ticket.id, ticket.workspaceId, input),
    onSuccess: async () => {
      setReason('');
      setSummary('');
      setCause('');
      setSelected('');
      setSuccess('Estado atualizado.');
      await onChanged();
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) await onChanged();
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!choice || mutation.isPending || ticketBusy) return;
    if (
      (choice.action === 'close' || (choice.action === 'reopen' && ticket.status === 'CLOSED')) &&
      !window.confirm(
        choice.action === 'close'
          ? 'Fechar este chamado? Novas interações exigirão reabertura por administrador ou gestor.'
          : 'Reabrir este chamado fechado e retornar à triagem?',
      )
    )
      return;
    const expectedVersion = ticket.version;
    let input: WorkflowRequest;
    if (choice.action === 'resolve')
      input = {
        action: 'resolve',
        expectedVersion,
        summary: summary.trim(),
        ...(cause ? { cause } : {}),
      };
    else if (choice.action === 'close') input = { action: 'close', expectedVersion };
    else if (choice.action === 'reopen')
      input = { action: 'reopen', expectedVersion, reason: reason.trim() };
    else
      input = {
        action: 'transitions',
        expectedVersion,
        toStatus: choice.to,
        ...(needsReason ? { reason: reason.trim() } : {}),
      };
    setSuccess('');
    mutation.mutate(input);
  }
  return (
    <section className="subpanel">
      <h2>Atendimento</h2>
      {ticket.status === 'ESCALATED' ? (
        <p className="callout">
          Chamado legado escalado. Administrador ou gestor pode recuperá-lo para triagem. A escalada
          técnica será implementada no Bloco 7.
        </p>
      ) : null}
      {!choice ? (
        <p>Nenhuma mudança de estado disponível para seu perfil neste momento.</p>
      ) : (
        <form className="form-stack" onSubmit={submit}>
          <fieldset
            className="workflow-fields form-stack"
            disabled={mutation.isPending || ticketBusy}
          >
            <label>
              <span>Ação de atendimento</span>
              <select
                value={choice.key}
                onChange={(event) => {
                  setSelected(event.target.value);
                  setSuccess('');
                }}
              >
                {available.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            {choice.to === 'IN_PROGRESS' && (!ticket.priority || !ticket.assignedToUserId) ? (
              <p className="field-hint">Defina prioridade e responsável ativo antes de iniciar.</p>
            ) : null}
            {needsReason ? (
              <label>
                <span>Motivo da alteração</span>
                <textarea
                  rows={3}
                  minLength={3}
                  maxLength={1000}
                  required
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
            ) : null}
            {choice.action === 'resolve' ? (
              <>
                <label>
                  <span>Resumo da resolução</span>
                  <textarea
                    rows={4}
                    minLength={10}
                    maxLength={4000}
                    required
                    value={summary}
                    onChange={(event) => setSummary(event.target.value)}
                  />
                </label>
                <label>
                  <span>Causa da resolução{requiresResolutionCause(ticket.type) ? ' *' : ''}</span>
                  <select
                    value={cause}
                    required={requiresResolutionCause(ticket.type)}
                    onChange={(event) => setCause(event.target.value as ResolutionCause | '')}
                  >
                    <option value="">Selecione</option>
                    {Object.entries(resolutionCauseLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="field-hint">
                  Resumo interno; não registra uma resposta pública. Se a causa não foi determinada,
                  explique no resumo.
                </p>
              </>
            ) : null}
            <button type="submit" className="sh-button">
              {mutation.isPending ? 'Atualizando…' : choice.label}
            </button>
          </fieldset>
        </form>
      )}
      {mutation.isError ? (
        <p className="callout" role="alert">
          {mutation.error.message}
          {mutation.error instanceof ApiError && mutation.error.status === 409
            ? ' Os campos foram preservados. Revise o estado atualizado antes de confirmar novamente.'
            : ''}
        </p>
      ) : null}
      {success ? <p role="status">{success}</p> : null}
    </section>
  );
}
