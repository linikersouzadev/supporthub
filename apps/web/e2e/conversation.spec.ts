import { expect, test, type Page } from '@playwright/test';

const email = process.env.E2E_ADMIN_EMAIL ?? 'admin@example.com';
const password = process.env.E2E_ADMIN_PASSWORD ?? 'change-this-local-password';
async function login(page: Page, account = email, secret = password) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(account);
  await page.getByLabel('Senha').fill(secret);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Ambiente autenticado do SupportHub' }),
  ).toBeVisible();
}
async function createTicket(page: Page, suffix: string) {
  const client = `Cliente conversa ${suffix}`;
  const subject = `Atendimento completo ${suffix}`;
  await page.getByRole('link', { name: 'Clientes', exact: true }).click();
  await page.getByRole('link', { name: 'Cadastrar cliente' }).click();
  await page.getByLabel('Nome', { exact: true }).fill(client);
  await page.getByRole('button', { name: 'Cadastrar cliente' }).click();
  await expect(page.getByRole('heading', { name: client })).toBeVisible();
  await page.getByRole('link', { name: 'Chamados', exact: true }).click();
  await page.getByRole('link', { name: 'Novo chamado' }).click();
  await page.getByLabel('Cliente *').selectOption({ label: client });
  await page.getByLabel('Tipo *').selectOption('ERROR');
  await page.getByLabel('Origem/canal *').selectOption('EMAIL');
  await page.getByLabel('Assunto *').fill(subject);
  await page
    .getByLabel('Descrição resumida *')
    .fill('Cliente relata dificuldade reproduzível na operação.');
  await page.getByRole('combobox', { name: 'Prioridade', exact: true }).selectOption('HIGH');
  await page
    .getByRole('combobox', { name: 'Responsável', exact: true })
    .selectOption({ label: 'Administrador E2E' });
  await page.getByRole('button', { name: 'Criar chamado' }).click();
  await expect(page.getByRole('heading', { name: subject })).toBeVisible();
  return subject;
}

test('ticket conversation completes the lifecycle and keeps history after reload', async ({
  page,
}) => {
  await login(page);
  const suffix = Date.now().toString();
  await createTicket(page, suffix);
  await page.getByRole('button', { name: 'Iniciar triagem', exact: true }).click();
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('Triagem');
  await page.getByRole('button', { name: 'Iniciar atendimento', exact: true }).click();
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('Em atendimento');

  const note = `Nota interna preservada ${suffix}`;
  await expect(page.getByLabel('Modalidade')).toHaveValue('INTERNAL_NOTE');
  await page.getByLabel('Conteúdo da mensagem').fill(note);
  await page.getByRole('button', { name: 'Adicionar nota interna' }).click();
  await expect(page.getByText(note, { exact: true })).toHaveCount(1);
  await page.getByLabel('Modalidade').selectOption('PUBLIC_REPLY');
  await page.getByLabel('Conteúdo da mensagem').fill('Orientação registrada para o cliente.');
  await page.getByRole('button', { name: 'Registrar resposta', exact: true }).click();
  await expect(
    page.getByText('Orientação registrada para o cliente.', { exact: true }),
  ).toHaveCount(1);

  await page.getByLabel('Motivo da alteração').fill('Aguardando confirmação do cliente.');
  await page.getByRole('button', { name: 'Aguardar cliente', exact: true }).click();
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('Aguardando cliente');
  await page.getByLabel('Modalidade').selectOption('CUSTOMER_MESSAGE');
  await page
    .getByLabel('Conteúdo da mensagem')
    .fill('Cliente confirmou o procedimento pelo telefone.');
  await page.getByRole('button', { name: 'Registrar mensagem do cliente', exact: true }).click();
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('Em atendimento');
  await expect(
    page.getByText('Cliente confirmou o procedimento pelo telefone.', { exact: true }),
  ).toHaveCount(1);

  await page.getByLabel('Ação de atendimento').selectOption('resolve');
  await page
    .getByLabel('Resumo da resolução')
    .fill('Configuração corrigida e confirmada com o cliente.');
  await page.getByLabel('Causa da resolução *').selectOption('CONFIGURATION');
  await page.getByRole('button', { name: 'Resolver chamado', exact: true }).click();
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('Resolvido');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Fechar chamado', exact: true }).click();
  await expect(page.getByText('Fechado', { exact: true }).first()).toBeVisible();
  await page
    .getByLabel('Motivo da alteração')
    .fill('Cliente relatou recorrência do mesmo problema.');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Reabrir chamado', exact: true }).click();
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('Triagem');

  await page.reload();
  await expect(page.getByLabel('Status', { exact: true })).toHaveValue('Triagem');
  await expect(page.getByText(note, { exact: true })).toHaveCount(1);
  await expect(page.getByText('Chamado resolvido', { exact: true })).toBeVisible();
  await expect(page.getByText('Chamado fechado', { exact: true })).toBeVisible();
  await expect(page.getByText('Chamado reaberto', { exact: true })).toBeVisible();
});

test('an analyst reads the conversation and cannot write through the API or UI', async ({
  page,
}) => {
  await login(page);
  const subject = await createTicket(page, `analyst-${Date.now()}`);
  const ticketPath = new URL(page.url()).pathname;
  await page.getByLabel('Conteúdo da mensagem').fill('Contexto interno consultável pelo analista.');
  await page.getByRole('button', { name: 'Adicionar nota interna' }).click();
  await expect(
    page.getByText('Contexto interno consultável pelo analista.', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Sair' }).click();
  await login(
    page,
    process.env.E2E_ANALYST_EMAIL ?? 'analyst-e2e@example.test',
    process.env.E2E_ANALYST_PASSWORD ?? 'analyst-e2e-local-password',
  );
  await page.goto(ticketPath);
  await expect(page.getByRole('heading', { name: subject })).toBeVisible();
  await expect(
    page.getByText('Contexto interno consultável pelo analista.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Adicionar nota interna' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Iniciar triagem' })).toHaveCount(0);
  const status = await page.evaluate(async (path) => {
    const response = await fetch(`http://localhost:3333${path}/messages`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'INTERNAL_NOTE',
        content: 'Escrita bloqueada.',
        clientMessageId: crypto.randomUUID(),
      }),
    });
    return response.status;
  }, ticketPath);
  expect(status).toBe(403);
});
