import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, analyst = false) {
  const email = analyst ? process.env.E2E_ANALYST_EMAIL : process.env.E2E_ADMIN_EMAIL;
  const password = analyst ? process.env.E2E_ANALYST_PASSWORD : process.env.E2E_ADMIN_PASSWORD;
  if (!email || !password)
    throw new Error('Execute pnpm verify:block6 --e2e para preparar as duas identidades.');
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Ambiente autenticado do SupportHub' }),
  ).toBeVisible();
}
async function context(page: Page) {
  const response = await page.request.get('http://localhost:3333/auth/session');
  expect(response.ok()).toBe(true);
  return (await response.json()).activeWorkspace.id as string;
}
async function ticket(page: Page) {
  const workspace = await context(page);
  const name = `Anexos ${crypto.randomUUID()}`;
  const headers = { origin: 'http://localhost:4173', 'x-workspace-id': workspace };
  const organization = await page.request.post('http://localhost:3333/organizations', {
    headers,
    data: { name },
  });
  expect(organization.status()).toBe(201);
  const response = await page.request.post('http://localhost:3333/tickets', {
    headers,
    data: {
      organizationId: (await organization.json()).id,
      type: 'QUESTION',
      channel: 'OTHER',
      subject: name,
      description: 'Evidência para o atendimento.',
    },
  });
  expect(response.status()).toBe(201);
  const id = (await response.json()).id as string;
  await page.goto(`/tickets/${id}`);
  await expect(page.getByRole('heading', { name })).toBeVisible();
  return { id, workspace, headers, name };
}
async function attach(
  page: Page,
  name: string,
  bytes: Buffer,
  kind: 'PUBLIC_REPLY' | 'INTERNAL_NOTE',
) {
  await page.getByLabel('Modalidade').selectOption(kind);
  await page.getByLabel('Conteúdo da mensagem').fill(`Registro ${name}`);
  await page
    .getByLabel('Selecionar arquivos')
    .setInputFiles({ name, mimeType: 'text/plain', buffer: bytes });
  await expect(page.getByText('Pronto', { exact: true })).toBeVisible();
  await page
    .getByRole('button', {
      name: kind === 'INTERNAL_NOTE' ? 'Adicionar nota interna' : 'Registrar resposta',
      exact: true,
    })
    .click();
  await expect(page.getByText(`Registro ${name}`, { exact: true })).toBeVisible();
  await expect(page.getByLabel('Selecionar arquivos')).toBeEnabled();
}

test('private attachment survives reload, downloads original bytes and stays out of the public projection', async ({
  page,
}) => {
  await login(page);
  const created = await ticket(page);
  await page.getByLabel('Conteúdo da mensagem').fill('Não publicar arquivo inválido.');
  await page
    .getByLabel('Selecionar arquivos')
    .setInputFiles({
      name: 'invalid.html',
      mimeType: 'text/html',
      buffer: Buffer.from('<script>bad</script>'),
    });
  await expect(page.getByRole('alert').filter({ hasText: 'Formato não aceito' })).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Conversa e histórico' })
      .getByText('Não publicar arquivo inválido.', { exact: true }),
  ).toHaveCount(0);
  const bytes = Buffer.from('Evidência interna, com acentuação.\n');
  await attach(page, 'diagnóstico-interno.txt', bytes, 'INTERNAL_NOTE');
  await attach(page, 'orientação.txt', Buffer.from('Orientação registrada.'), 'PUBLIC_REPLY');
  await page.reload();
  const files = page.getByRole('region', { name: 'Arquivos do chamado' });
  await expect(files.getByText('diagnóstico-interno.txt')).toBeVisible();
  const downloaded = page.waitForEvent('download');
  await files.getByRole('button', { name: 'Baixar diagnóstico-interno.txt', exact: true }).click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe('diagnóstico-interno.txt');
  expect(await readFile((await download.path())!)).toEqual(bytes);
  const publicList = await page.request.get(
    `http://localhost:3333/tickets/${created.id}/attachments?audience=PUBLIC`,
    { headers: created.headers },
  );
  expect(publicList.status()).toBe(200);
  const body = await publicList.text();
  expect(body).not.toContain('diagnóstico-interno');
  expect(body).toContain('orientação.txt');
  const publicHistory = await page.request.get(
    `http://localhost:3333/tickets/${created.id}/timeline?audience=PUBLIC`,
    { headers: created.headers },
  );
  expect(await publicHistory.text()).not.toContain('diagnóstico-interno');
});

test('analyst can download evidence but cannot upload or cancel it', async ({ page }) => {
  await login(page);
  const created = await ticket(page);
  await attach(page, 'analista.log', Buffer.from('Log permitido ao analista.'), 'INTERNAL_NOTE');
  const listed = await page.request.get(`http://localhost:3333/tickets/${created.id}/attachments`, {
    headers: created.headers,
  });
  const attachmentId = (await listed.json()).items[0].id as string;
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await login(page, true);
  await page.goto(`/tickets/${created.id}`);
  await expect(page.getByRole('heading', { name: created.name })).toBeVisible();
  await expect(page.getByLabel('Selecionar arquivos')).toHaveCount(0);
  const download = page.waitForEvent('download');
  await page
    .getByRole('region', { name: 'Arquivos do chamado' })
    .getByRole('button', { name: 'Baixar analista.log' })
    .click();
  expect((await download).suggestedFilename()).toBe('analista.log');
  const headers = { origin: 'http://localhost:4173', 'x-workspace-id': await context(page) };
  const rejected = await page.request.post(
    `http://localhost:3333/tickets/${created.id}/attachments?kind=INTERNAL_NOTE&clientUploadId=${crypto.randomUUID()}`,
    {
      headers,
      multipart: {
        file: { name: 'blocked.txt', mimeType: 'text/plain', buffer: Buffer.from('blocked') },
      },
    },
  );
  expect(rejected.status()).toBe(403);
  expect(
    (
      await page.request.delete(
        `http://localhost:3333/tickets/${created.id}/attachments/${attachmentId}`,
        { headers },
      )
    ).status(),
  ).toBe(403);
});
