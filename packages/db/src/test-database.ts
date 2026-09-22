/** Destructive test fixtures must never run against the development/production database. */
export function assertTestDatabaseUrl(value: string): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('TEST_DATABASE_URL inválida.');
  }
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !/^[a-z0-9_-]+_test(?:_[a-z0-9_-]+)?$/i.test(decodeURIComponent(url.pathname.slice(1)))
  ) {
    throw new Error('Use um banco isolado com nome terminado em _test (ou _test_sufixo).');
  }
}
