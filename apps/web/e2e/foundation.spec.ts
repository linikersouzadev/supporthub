import { expect, test } from '@playwright/test';

const email = process.env.E2E_ADMIN_EMAIL ?? 'admin@example.com';
const password = process.env.E2E_ADMIN_PASSWORD ?? 'change-this-local-password';

test('administrator can authenticate, preserve session on reload and logout', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();

  await expect(page.getByRole('heading', { name: 'Ambiente autenticado do SupportHub' })).toBeVisible();
  await expect(page.getByText('SupportHub Local', { exact: true }).first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ambiente autenticado do SupportHub' })).toBeVisible();

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
});

test('administrator can create client context and edit a contact', async ({ page }) => {
  const suffix = Date.now().toString();
  const clientName = `Cliente E2E ${suffix}`;
  const projectName = `Empreendimento E2E ${suffix}`;
  const contactName = `Contato E2E ${suffix}`;

  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();

  await page.getByRole('link', { name: 'Clientes' }).click();
  await page.getByRole('link', { name: 'Cadastrar cliente' }).click();
  await page.getByLabel('Nome').fill(clientName);
  await page.getByLabel('Observações').fill('Criado pelo smoke E2E do Bloco 3.');
  await page.getByRole('button', { name: 'Cadastrar cliente' }).click();
  await expect(page.getByRole('heading', { name: clientName })).toBeVisible();

  await page.getByLabel('Nome do empreendimento').fill(projectName);
  await page.getByRole('button', { name: 'Adicionar' }).click();
  await expect(page.getByText(projectName, { exact: true })).toBeVisible();

  const contactForm = page.locator('form.client-grid-form');
  await contactForm.getByLabel('Nome').fill(contactName);
  await contactForm.getByLabel('Cargo/Função').fill('Almoxarife');
  await contactForm.getByLabel('Empreendimento').selectOption({ label: projectName });
  await contactForm.getByRole('button', { name: 'Adicionar contato' }).click();
  await expect(page.getByText(contactName, { exact: true })).toBeVisible();

  const contactRow = page.locator('tr').filter({ hasText: contactName });
  await contactRow.getByRole('button', { name: 'Editar' }).click();
  await contactRow.getByLabel(`Função de ${contactName}`).fill('Responsável pelo estoque');
  await contactRow.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Responsável pelo estoque', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
});

test('administrator can create and classify a ticket', async ({ page }) => {
  const suffix = Date.now().toString();
  const clientName = `Cliente Ticket E2E ${suffix}`;
  const subject = `Chamado E2E ${suffix}`;

  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();

  await page.getByRole('link', { name: 'Clientes' }).click();
  await page.getByRole('link', { name: 'Cadastrar cliente' }).click();
  await page.getByLabel('Nome').fill(clientName);
  await page.getByRole('button', { name: 'Cadastrar cliente' }).click();
  await expect(page.getByRole('heading', { name: clientName })).toBeVisible();

  await page.getByRole('link', { name: 'Chamados' }).click();
  await page.getByRole('link', { name: 'Novo chamado' }).click();
  await page.getByLabel('Cliente *').selectOption({ label: clientName });
  await page.getByLabel('Tipo *').selectOption('QUESTION');
  await page.getByLabel('Origem/canal *').selectOption('PHONE');
  await page.getByLabel('Assunto *').fill(subject);
  await page.getByLabel('Descrição resumida *').fill('Dúvida operacional criada pelo smoke E2E do Bloco 4.');
  await page.getByRole('button', { name: 'Criar chamado' }).click();

  await expect(page.getByRole('heading', { name: subject })).toBeVisible();
  await expect(page.getByLabel('Status')).toHaveValue('Novo');

  await page.getByLabel('Prioridade').selectOption('MEDIUM');
  await page.getByRole('button', { name: 'Salvar classificação' }).click();
  await expect(page.getByLabel('Prioridade')).toHaveValue('MEDIUM');

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
});
