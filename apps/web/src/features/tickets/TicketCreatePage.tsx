import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSession } from '../auth/useSession.js';
import { listContacts, listOrganizations, listProjects } from '../clients/clients.api.js';
import {
  createTicket,
  listTicketAssignees,
  ticketChannelLabels,
  ticketPriorityLabels,
  ticketTypeLabels,
  type TicketChannel,
  type TicketPriority,
  type TicketType,
} from './tickets.api.js';

export function TicketCreatePage() {
  const session = useSession();
  const workspaceId = session.data?.activeWorkspace?.id ?? '';
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [organizationId, setOrganizationId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [contactId, setContactId] = useState('');
  const [type, setType] = useState<TicketType | ''>('');
  const [channel, setChannel] = useState<TicketChannel | ''>('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TicketPriority | ''>('');
  const [assignedToUserId, setAssignedToUserId] = useState('');

  const organizations = useQuery({
    queryKey: ['workspace-scoped', workspaceId, 'clients', 'ticket-create-organizations'],
    queryFn: ({ signal }) => listOrganizations({ status: 'ACTIVE', pageSize: 100 }, signal),
  });
  const projects = useQuery({
    queryKey: [
      'workspace-scoped',
      workspaceId,
      'clients',
      'ticket-create-projects',
      organizationId,
    ],
    queryFn: ({ signal }) =>
      listProjects(organizationId, { status: 'ACTIVE', pageSize: 100 }, signal),
    enabled: Boolean(organizationId),
  });
  const contacts = useQuery({
    queryKey: [
      'workspace-scoped',
      workspaceId,
      'clients',
      'ticket-create-contacts',
      organizationId,
    ],
    queryFn: ({ signal }) =>
      listContacts({ organizationId, status: 'ACTIVE', pageSize: 100 }, signal),
    enabled: Boolean(organizationId),
  });
  const assignees = useQuery({
    queryKey: ['workspace-scoped', workspaceId, 'tickets', 'assignees'],
    queryFn: ({ signal }) => listTicketAssignees(signal, workspaceId),
  });

  const contactOptions = useMemo(
    () =>
      (contacts.data?.items ?? []).filter(
        (contact) => !projectId || !contact.projectId || contact.projectId === projectId,
      ),
    [contacts.data?.items, projectId],
  );

  const mutation = useMutation({
    mutationKey: ['ticket-operation', workspaceId],
    mutationFn: () => {
      if (!organizationId || !type || !channel) throw new Error('Preencha os campos obrigatórios.');
      return createTicket(
        {
          organizationId,
          projectId: projectId || null,
          contactId: contactId || null,
          type,
          channel,
          subject,
          description,
          priority: priority || null,
          assignedToUserId: assignedToUserId || null,
        },
        workspaceId,
      );
    },
    onSuccess: async (ticket) => {
      await queryClient.invalidateQueries({
        queryKey: ['workspace-scoped', workspaceId, 'tickets'],
      });
      await navigate(`/tickets/${ticket.id}`, { replace: true });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    mutation.mutate();
  }

  return (
    <section className="panel narrow-panel">
      <p className="eyebrow">Chamados</p>
      <h1>Novo chamado</h1>
      <p className="lead compact">
        Registre o contexto mínimo agora; prioridade e responsável podem ser definidos durante a
        triagem.
      </p>

      <form className="subpanel ticket-form" onSubmit={submit}>
        <label className="span-2">
          <span>Cliente *</span>
          <select
            value={organizationId}
            onChange={(event) => {
              setOrganizationId(event.target.value);
              setProjectId('');
              setContactId('');
            }}
            required
          >
            <option value="">Selecione</option>
            {organizations.data?.items.map((organization) => (
              <option key={organization.id} value={organization.id}>
                {organization.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Empreendimento</span>
          <select
            value={projectId}
            onChange={(event) => {
              setProjectId(event.target.value);
              setContactId('');
            }}
            disabled={!organizationId}
          >
            <option value="">Não informado</option>
            {projects.data?.items.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
                {project.code ? ` · ${project.code}` : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Contato</span>
          <select
            value={contactId}
            onChange={(event) => setContactId(event.target.value)}
            disabled={!organizationId}
          >
            <option value="">Não identificado</option>
            {contactOptions.map((contact) => (
              <option key={contact.id} value={contact.id}>
                {contact.name}
                {contact.roleTitle ? ` · ${contact.roleTitle}` : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Tipo *</span>
          <select
            value={type}
            onChange={(event) => setType(event.target.value as TicketType | '')}
            required
          >
            <option value="">Selecione</option>
            {Object.entries(ticketTypeLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Origem/canal *</span>
          <select
            value={channel}
            onChange={(event) => setChannel(event.target.value as TicketChannel | '')}
            required
          >
            <option value="">Selecione</option>
            {Object.entries(ticketChannelLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="span-2">
          <span>Assunto *</span>
          <input
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            minLength={3}
            maxLength={200}
            required
          />
        </label>
        <label className="span-2">
          <span>Descrição resumida *</span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            minLength={3}
            maxLength={8000}
            rows={7}
            required
          />
        </label>
        <label>
          <span>Prioridade</span>
          <select
            value={priority}
            onChange={(event) => setPriority(event.target.value as TicketPriority | '')}
          >
            <option value="">Definir na triagem</option>
            {Object.entries(ticketPriorityLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Responsável</span>
          <select
            value={assignedToUserId}
            onChange={(event) => setAssignedToUserId(event.target.value)}
          >
            <option value="">Definir na triagem</option>
            {assignees.data?.items.map((assignee) => (
              <option key={assignee.userId} value={assignee.userId}>
                {assignee.name}
              </option>
            ))}
          </select>
        </label>

        {mutation.isError ? (
          <div className="callout span-2" role="alert">
            {mutation.error instanceof Error
              ? mutation.error.message
              : 'Não foi possível criar o chamado.'}
          </div>
        ) : null}
        <div className="form-actions span-2">
          <Link className="button-secondary link-button" to="/tickets">
            Cancelar
          </Link>
          <button className="sh-button" type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? 'Criando…' : 'Criar chamado'}
          </button>
        </div>
      </form>
    </section>
  );
}
