import { readFile, readdir } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';

const root = process.cwd();
const ignored = new Set(['.git', 'node_modules', 'dist', 'coverage', '.turbo', '.pnpm-store']);
const textExtensions = new Set([
  '.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.yml', '.yaml', '.md', '.env', '.prisma', '.css', '.html',
]);
const patterns = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /AKIA[0-9A-Z]{16}/,
  /(?:api[_-]?key|secret|token|password)\s*[:=]\s*["'][A-Za-z0-9_\-\/+=]{24,}["']/i,
];
const allowlistedNames = new Set(['.env.example']);
const findings = [];

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (ignored.has(entry.name)) continue;
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      await walk(fullPath);
      continue;
    }
    if (allowlistedNames.has(entry.name)) continue;
    if (!textExtensions.has(extname(entry.name)) && !entry.name.startsWith('.env')) continue;

    const content = await readFile(fullPath, 'utf8');
    for (const pattern of patterns) {
      if (pattern.test(content)) {
        findings.push(relative(root, fullPath));
        break;
      }
    }
  }
}

await walk(root);

if (findings.length > 0) {
  process.stderr.write(`Potential secrets found:\n${findings.map((file) => `- ${file}`).join('\n')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write('Secret scan passed: no obvious credential patterns found.\n');
}
