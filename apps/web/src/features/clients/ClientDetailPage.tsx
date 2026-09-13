import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useSession } from '../auth/useSession.js';
import {
  createContact,
  createProject,
  getOrganization,
  listContacts,
  listProjects,
  setContactActive,
  setOrganizationActive,
  setProjectActive,
  updateContact,
  updateOrganization,
  updateProject,
  type Contact,
  type Organization,
  type Project,
} from './clients.api.js';

function statusLabel(status: 'ACTIVE' | 'INACTIVE') {
  return status === 'ACTIVE' ? 'Ativo' : 'Inativo';
}

export function ClientDetailPage() {
  const { organizationId } = useParams();
  const session = useSession();
  const queryClient = useQueryClient();
  const canWrite = Boolean(session.data?.permissions.includes('clients.write'));
  const canDisable = Boolean(session.data?.permissions.includes('clients.disable'));
  const id = organizationId ?? '';

  const organization = useQuery({
    queryKey: ['workspace-scoped', 'clients', 'organization', id],
    queryFn: ({ signal }) => getOrganization(id, signal),
    enabled: Boolean(id),
  });
  const projects = useQuery({
    queryKey: ['workspace-scoped', 'clients', 'projects', id],
    queryFn: ({ signal }) => listProjects(id, { pageSize: 100 }, signal),
    enabled: Boolean(id),
  });
  const contacts = useQuery({
    queryKey: ['workspace-scoped', 'clients', 'contacts', id],
    queryFn: ({ signal }) => listContacts({ organizationId: id, pageSize: 100 }, signal),
    enabled: Boolean(id),
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['workspace-scoped', 'clients'] });
  };

  if (organization.isPending) return <section className="panel"><p>Carregando cliente…</p></section>;
  if (organization.isError || !organization.data) {
    return <section className="panel"><div className="callout" role="alert">Não foi possível carregar este cliente.</div><Link className="text-link" to="/clients">Voltar para clientes</Link></section>;
  }

  return (
    <section className="panel">
      <div className="page-header">
        <div>
          <p className="eyebrow">Clientes</p>
          <h1>{organization.data.name}</h1>
          <p className="lead compact">Cadastro operacional do cliente, seus empreendimentos e contatos.</p>
        </div>
        <Link className="button-secondary link-button" to="/clients">Voltar</Link>
      </div>

      <OrganizationSection
        organization={organization.data}
        canWrite={canWrite}
        canDisable={canDisable}
        onChanged={refresh}
      />

      <section className="subpanel" aria-labelledby="projects-title">
        <div className="section-heading"><div><h2 id="projects-title">Empreendimentos</h2><p className="helper-text">Obras ou unidades operacionais vinculadas a este cliente.</p></div></div>
        {canWrite && organization.data.status === 'ACTIVE' ? <ProjectCreateForm organizationId={id} onCreated={refresh} /> : null}
        {organization.data.status === 'INACTIVE' ? <div className="callout warning" role="status">Reative o cliente para cadastrar novos empreendimentos ou contatos.</div> : null}
        {projects.isPending ? <p>Carregando empreendimentos…</p> : null}
        {projects.isError ? <div className="callout" role="alert">Não foi possível carregar os empreendimentos.</div> : null}
        {projects.data?.items.length === 0 ? <p className="muted-text">Nenhum empreendimento cadastrado.</p> : null}
        {projects.data?.items.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Nome</th><th>Código</th><th>Contatos</th><th>Status</th><th>Ações</th></tr></thead>
              <tbody>
                {projects.data.items.map((project) => (
                  <ProjectRow key={project.id} project={project} canWrite={canWrite} canDisable={canDisable} organizationActive={organization.data.status === 'ACTIVE'} onChanged={refresh} />
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <section className="subpanel" aria-labelledby="contacts-title">
        <div className="section-heading"><div><h2 id="contacts-title">Contatos</h2><p className="helper-text">Pessoas externas relacionadas ao cliente e, opcionalmente, a um empreendimento.</p></div></div>
        {canWrite && organization.data.status === 'ACTIVE' ? (
          <ContactCreateForm organizationId={id} projects={projects.data?.items ?? []} onCreated={refresh} />
        ) : null}
        {contacts.isPending ? <p>Carregando contatos…</p> : null}
        {contacts.isError ? <div className="callout" role="alert">Não foi possível carregar os contatos.</div> : null}
        {contacts.data?.items.length === 0 ? <p className="muted-text">Nenhum contato cadastrado.</p> : null}
        {contacts.data?.items.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Nome</th><th>Função</th><th>Contato</th><th>Empreendimento</th><th>Status</th><th>Ações</th></tr></thead>
              <tbody>
                {contacts.data.items.map((contact) => (
                  <ContactRow key={contact.id} contact={contact} projects={projects.data?.items ?? []} canWrite={canWrite} canDisable={canDisable} organizationActive={organization.data.status === 'ACTIVE'} onChanged={refresh} />
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <p className="helper-text history-note">Histórico de atendimentos será disponibilizado quando o módulo de chamados for implementado.</p>
    </section>
  );
}

function OrganizationSection({ organization, canWrite, canDisable, onChanged }: { organization: Organization; canWrite: boolean; canDisable: boolean; onChanged: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(organization.name);
  const [notes, setNotes] = useState(organization.notes ?? '');
  useEffect(() => { setName(organization.name); setNotes(organization.notes ?? ''); }, [organization.name, organization.notes]);

  const update = useMutation({
    mutationFn: () => updateOrganization(organization.id, { name, notes: notes.trim() || null }),
    onSuccess: async () => { setEditing(false); await onChanged(); },
  });
  const status = useMutation({
    mutationFn: (active: boolean) => setOrganizationActive(organization.id, active),
    onSuccess: onChanged,
  });

  return (
    <section className="subpanel">
      <div className="section-heading">
        <div><h2>Dados do cliente</h2><span className={`badge ${organization.status === 'ACTIVE' ? 'success' : 'muted'}`}>{statusLabel(organization.status)}</span></div>
        <div className="row-actions">
          {canWrite ? <button className="button-secondary" type="button" onClick={() => setEditing((value) => !value)}>{editing ? 'Cancelar edição' : 'Editar'}</button> : null}
          {canDisable ? organization.status === 'ACTIVE' ? (
            <button className="button-danger-ghost" type="button" onClick={() => window.confirm('Este cliente ficará inativo, mas seus dados e histórico serão preservados. Continuar?') && status.mutate(false)}>Desativar</button>
          ) : (
            <button className="button-secondary" type="button" onClick={() => status.mutate(true)}>Reativar</button>
          ) : null}
        </div>
      </div>
      {editing ? (
        <form className="form-stack client-edit-form" onSubmit={(event) => { event.preventDefault(); update.mutate(); }}>
          <label><span>Nome</span><input value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={160} required /></label>
          <label><span>Observações</span><textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={4000} rows={4} /></label>
          {update.isError ? <div className="callout" role="alert">{update.error instanceof Error ? update.error.message : 'Não foi possível atualizar.'}</div> : null}
          <div className="form-actions"><button className="sh-button" type="submit" disabled={update.isPending}>Salvar alterações</button></div>
        </form>
      ) : (
        <dl className="detail-grid">
          <div><dt>Status</dt><dd>{statusLabel(organization.status)}</dd></div>
          <div><dt>Empreendimentos</dt><dd>{organization.projectCount}</dd></div>
          <div><dt>Contatos</dt><dd>{organization.contactCount}</dd></div>
          <div><dt>Criado em</dt><dd>{new Date(organization.createdAt).toLocaleDateString('pt-BR')}</dd></div>
          <div className="detail-wide"><dt>Observações</dt><dd>{organization.notes || '—'}</dd></div>
        </dl>
      )}
    </section>
  );
}

function ProjectCreateForm({ organizationId, onCreated }: { organizationId: string; onCreated: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const mutation = useMutation({
    mutationFn: () => createProject(organizationId, { name, code: code.trim() || null }),
    onSuccess: async () => { setName(''); setCode(''); await onCreated(); },
  });
  return (
    <form className="inline-form client-inline-form" onSubmit={(event) => { event.preventDefault(); mutation.mutate(); }}>
      <label><span>Nome do empreendimento</span><input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={160} /></label>
      <label><span>Código (opcional)</span><input value={code} onChange={(event) => setCode(event.target.value)} maxLength={80} /></label>
      <button className="sh-button" type="submit" disabled={mutation.isPending}>Adicionar</button>
      {mutation.isError ? <div className="callout inline-error" role="alert">{mutation.error instanceof Error ? mutation.error.message : 'Falha ao criar empreendimento.'}</div> : null}
    </form>
  );
}

function ProjectRow({ project, canWrite, canDisable, organizationActive, onChanged }: { project: Project; canWrite: boolean; canDisable: boolean; organizationActive: boolean; onChanged: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project.name);
  const [code, setCode] = useState(project.code ?? '');
  const [notes, setNotes] = useState(project.notes ?? '');
  const update = useMutation({ mutationFn: () => updateProject(project.id, { name, code: code.trim() || null, notes: notes.trim() || null }), onSuccess: async () => { setEditing(false); await onChanged(); } });
  const status = useMutation({ mutationFn: (active: boolean) => setProjectActive(project.id, active), onSuccess: onChanged });

  if (editing) {
    return (
      <tr>
        <td><div className="stacked-inputs"><input aria-label={`Nome de ${project.name}`} value={name} onChange={(event) => setName(event.target.value)} /><textarea aria-label={`Observações de ${project.name}`} value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} /></div></td>
        <td><input aria-label={`Código de ${project.name}`} value={code} onChange={(event) => setCode(event.target.value)} /></td>
        <td>{project.contactCount ?? 0}</td>
        <td>{statusLabel(project.status)}</td>
        <td><div className="row-actions"><button className="sh-button" type="button" onClick={() => update.mutate()} disabled={update.isPending}>Salvar</button><button className="button-secondary" type="button" onClick={() => { setName(project.name); setCode(project.code ?? ''); setNotes(project.notes ?? ''); setEditing(false); }}>Cancelar</button></div></td>
      </tr>
    );
  }

  return (
    <tr>
      <td><strong>{project.name}</strong></td><td>{project.code || '—'}</td><td>{project.contactCount ?? 0}</td>
      <td><span className={`badge ${project.status === 'ACTIVE' ? 'success' : 'muted'}`}>{statusLabel(project.status)}</span></td>
      <td><div className="row-actions">
        {canWrite ? <button className="button-secondary" type="button" onClick={() => setEditing(true)}>Editar</button> : null}
        {canDisable ? project.status === 'ACTIVE' ? (
          <button className="button-danger-ghost" type="button" onClick={() => window.confirm('Este empreendimento ficará inativo, mas seus dados serão preservados. Continuar?') && status.mutate(false)}>Desativar</button>
        ) : (
          <button className="button-secondary" type="button" disabled={!organizationActive} title={!organizationActive ? 'Reative o cliente primeiro.' : undefined} onClick={() => status.mutate(true)}>Reativar</button>
        ) : null}
      </div></td>
    </tr>
  );
}

function ContactCreateForm({ organizationId, projects, onCreated }: { organizationId: string; projects: Project[]; onCreated: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [projectId, setProjectId] = useState('');
  const [notes, setNotes] = useState('');
  const mutation = useMutation({
    mutationFn: () => createContact({ organizationId, projectId: projectId || null, name, roleTitle: roleTitle.trim() || null, email: email.trim() || null, phone: phone.trim() || null, notes: notes.trim() || null }),
    onSuccess: async () => { setName(''); setRoleTitle(''); setEmail(''); setPhone(''); setProjectId(''); setNotes(''); await onCreated(); },
  });
  const activeProjects = projects.filter((project) => project.status === 'ACTIVE');

  return (
    <form className="client-grid-form" onSubmit={(event) => { event.preventDefault(); mutation.mutate(); }}>
      <label><span>Nome</span><input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={160} /></label>
      <label><span>Cargo/Função</span><input value={roleTitle} onChange={(event) => setRoleTitle(event.target.value)} maxLength={120} /></label>
      <label><span>E-mail</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={320} /></label>
      <label><span>Telefone</span><input value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={40} /></label>
      <label><span>Empreendimento</span><select value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Nenhum específico</option>{activeProjects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
      <label className="span-2"><span>Observações</span><textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} maxLength={4000} /></label>
      <div className="form-actions span-2"><button className="sh-button" type="submit" disabled={mutation.isPending}>Adicionar contato</button></div>
      {mutation.isError ? <div className="callout span-2" role="alert">{mutation.error instanceof Error ? mutation.error.message : 'Falha ao criar contato.'}</div> : null}
    </form>
  );
}

function ContactRow({ contact, projects, canWrite, canDisable, organizationActive, onChanged }: { contact: Contact; projects: Project[]; canWrite: boolean; canDisable: boolean; organizationActive: boolean; onChanged: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(contact.name);
  const [roleTitle, setRoleTitle] = useState(contact.roleTitle ?? '');
  const [email, setEmail] = useState(contact.email ?? '');
  const [phone, setPhone] = useState(contact.phone ?? '');
  const [projectId, setProjectId] = useState(contact.projectId ?? '');
  const [notes, setNotes] = useState(contact.notes ?? '');
  const update = useMutation({
    mutationFn: () => updateContact(contact.id, { name, roleTitle: roleTitle.trim() || null, email: email.trim() || null, phone: phone.trim() || null, projectId: projectId || null, notes: notes.trim() || null }),
    onSuccess: async () => { setEditing(false); await onChanged(); },
  });
  const status = useMutation({ mutationFn: (active: boolean) => setContactActive(contact.id, active), onSuccess: onChanged });
  const activeProjects = projects.filter((project) => project.status === 'ACTIVE' || project.id === contact.projectId);

  if (editing) {
    return (
      <tr>
        <td><div className="stacked-inputs"><input aria-label={`Nome de ${contact.name}`} value={name} onChange={(event) => setName(event.target.value)} /><textarea aria-label={`Observações de ${contact.name}`} value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} /></div></td>
        <td><input aria-label={`Função de ${contact.name}`} value={roleTitle} onChange={(event) => setRoleTitle(event.target.value)} /></td>
        <td><div className="stacked-inputs"><input aria-label={`E-mail de ${contact.name}`} type="email" value={email} onChange={(event) => setEmail(event.target.value)} /><input aria-label={`Telefone de ${contact.name}`} value={phone} onChange={(event) => setPhone(event.target.value)} /></div></td>
        <td><select aria-label={`Empreendimento de ${contact.name}`} value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Nenhum</option>{activeProjects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></td>
        <td>{statusLabel(contact.status)}</td>
        <td><div className="row-actions"><button className="sh-button" type="button" onClick={() => update.mutate()} disabled={update.isPending}>Salvar</button><button className="button-secondary" type="button" onClick={() => { setName(contact.name); setRoleTitle(contact.roleTitle ?? ''); setEmail(contact.email ?? ''); setPhone(contact.phone ?? ''); setProjectId(contact.projectId ?? ''); setNotes(contact.notes ?? ''); setEditing(false); }}>Cancelar</button></div></td>
      </tr>
    );
  }

  return (
    <tr>
      <td><strong>{contact.name}</strong></td><td>{contact.roleTitle || '—'}</td>
      <td><div className="contact-lines"><span>{contact.email || '—'}</span><span>{contact.phone || '—'}</span></div></td>
      <td>{contact.project?.name ?? '—'}</td>
      <td><span className={`badge ${contact.status === 'ACTIVE' ? 'success' : 'muted'}`}>{statusLabel(contact.status)}</span></td>
      <td><div className="row-actions">
        {canWrite ? <button className="button-secondary" type="button" onClick={() => setEditing(true)}>Editar</button> : null}
        {canDisable ? contact.status === 'ACTIVE' ? (
          <button className="button-danger-ghost" type="button" onClick={() => window.confirm('Este contato ficará inativo, mas seus dados serão preservados. Continuar?') && status.mutate(false)}>Desativar</button>
        ) : (
          <button className="button-secondary" type="button" disabled={!organizationActive || Boolean(contact.project && contact.project.status !== 'ACTIVE')} onClick={() => status.mutate(true)}>Reativar</button>
        ) : null}
      </div></td>
    </tr>
  );
}
