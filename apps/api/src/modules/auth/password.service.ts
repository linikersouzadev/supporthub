import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  type ScryptOptions,
} from 'node:crypto';
import { AppError } from '../../shared/errors/app-error.js';

const VERSION = '1';
const N = 16_384;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;
const MAX_MEMORY = 64 * 1024 * 1024;

function scryptAsync(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, options, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derivedKey);
    });
  });
}

export function validatePasswordPolicy(password: string): void {
  if (password.length < 10 || password.length > 128) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'A senha deve possuir entre 10 e 128 caracteres.',
    );
  }
}

export async function hashPassword(password: string): Promise<string> {
  validatePasswordPolicy(password);
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt, KEY_LENGTH, {
    N,
    r: R,
    p: P,
    maxmem: MAX_MEMORY,
  });

  return [
    'scrypt',
    `v=${VERSION}`,
    `N=${N}`,
    `r=${R}`,
    `p=${P}`,
    salt.toString('base64url'),
    derived.toString('base64url'),
  ].join('$');
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  try {
    const [algorithm, versionPart, nPart, rPart, pPart, saltPart, hashPart] = encoded.split('$');
    if (
      algorithm !== 'scrypt' ||
      versionPart !== `v=${VERSION}` ||
      !nPart?.startsWith('N=') ||
      !rPart?.startsWith('r=') ||
      !pPart?.startsWith('p=') ||
      !saltPart ||
      !hashPart
    ) {
      return false;
    }

    const n = Number(nPart.slice(2));
    const r = Number(rPart.slice(2));
    const p = Number(pPart.slice(2));
    if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p)) return false;

    const salt = Buffer.from(saltPart, 'base64url');
    const expected = Buffer.from(hashPart, 'base64url');
    const actual = await scryptAsync(password, salt, expected.length, {
      N: n,
      r,
      p,
      maxmem: MAX_MEMORY,
    });

    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

// Used when an e-mail does not exist to make credential failures less distinguishable by timing.
export async function consumeFakePasswordWork(password: string): Promise<void> {
  const salt = Buffer.from('supporthub-fake-auth-salt');
  await scryptAsync(password, salt, KEY_LENGTH, { N, r: R, p: P, maxmem: MAX_MEMORY });
}
