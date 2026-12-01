import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const SECURITY = '/usr/bin/security';
const ITEM_NOT_FOUND = 44;

export class KeychainError extends Error {
  constructor(message) {
    super(message);
    this.name = 'KeychainError';
  }
}

export function keychainAvailable() {
  return process.platform === 'darwin' && fs.existsSync(SECURITY);
}

function assertIdentifier(value, label) {
  if (!/^[A-Za-z0-9._-]+$/.test(value)) {
    throw new KeychainError(`${label} contains unsupported characters`);
  }
}

function assertSecret(secret) {
  if (!secret) throw new KeychainError('secret is empty');
  // `security -i` parses one command per line and treats quotes/backslashes
  // specially. API keys are printable ASCII; reject anything that needs escaping.
  if (!/^[\x21-\x7e]+$/.test(secret) || /["'\\]/.test(secret) || secret.startsWith('-')) {
    throw new KeychainError('secret contains characters unsupported by the Keychain CLI');
  }
}

export function getSecret({ service, account }) {
  assertIdentifier(service, 'service');
  assertIdentifier(account, 'account');

  const result = spawnSync(
    SECURITY,
    ['find-generic-password', '-s', service, '-a', account, '-w'],
    {
      encoding: 'utf8',
      timeout: 15_000,
    }
  );

  if (result.status === ITEM_NOT_FOUND) return null;
  if (result.status !== 0) {
    // Never surface stderr: it may echo the item or a command containing the secret.
    throw new KeychainError(`Keychain read failed (status ${result.status})`);
  }

  const secret = result.stdout.replace(/\r?\n$/, '');
  return secret.length > 0 ? secret : null;
}

export function setSecret({ service, account, secret }) {
  assertIdentifier(service, 'service');
  assertIdentifier(account, 'account');
  assertSecret(secret);

  // Write through `security -i` so the secret arrives on stdin, not in argv
  // (argv is visible to other local processes via `ps`).
  const command = `add-generic-password -U -s ${service} -a ${account} -w ${secret}\n`;
  const result = spawnSync(SECURITY, ['-i'], {
    input: command,
    encoding: 'utf8',
    timeout: 15_000,
  });

  if (result.status !== 0) {
    throw new KeychainError(`Keychain write failed (status ${result.status})`);
  }
}

export function deleteSecret({ service, account }) {
  assertIdentifier(service, 'service');
  assertIdentifier(account, 'account');

  const result = spawnSync(SECURITY, ['delete-generic-password', '-s', service, '-a', account], {
    encoding: 'utf8',
    timeout: 15_000,
  });

  if (result.status !== 0 && result.status !== ITEM_NOT_FOUND) {
    throw new KeychainError(`Keychain delete failed (status ${result.status})`);
  }
}
