import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const SECURITY = '/usr/bin/security';
const ITEM_NOT_FOUND = 44;
const DEFAULT_SERVICE = 'com.capturebrowser.pi.provider';

export class ProviderKeychainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderKeychainError';
  }
}

function serviceName(): string {
  const configured = process.env.PI_PROVIDER_KEYCHAIN_SERVICE;
  if (configured && configured.trim().length > 0) return configured.trim();

  const profile = process.env.BMR_PROFILE?.trim();
  if (!profile || profile === 'production') return DEFAULT_SERVICE;
  return `${DEFAULT_SERVICE}.${profile}`;
}

export function providerKeychainAvailable(): boolean {
  return process.platform === 'darwin' && fs.existsSync(SECURITY);
}

function assertProviderId(providerId: string): void {
  if (!/^[A-Za-z0-9._-]+$/.test(providerId)) {
    throw new ProviderKeychainError('provider id contains unsupported characters');
  }
}

function assertSecret(secret: string): void {
  if (!secret) throw new ProviderKeychainError('secret is empty');
  if (!/^[\x21-\x7e]+$/.test(secret) || /["'\\]/.test(secret) || secret.startsWith('-')) {
    throw new ProviderKeychainError('secret contains characters unsupported by the Keychain CLI');
  }
}

export function readProviderSecret(providerId: string): string | null {
  assertProviderId(providerId);
  if (!providerKeychainAvailable()) {
    throw new ProviderKeychainError('macOS Keychain is unavailable');
  }

  const result = spawnSync(
    SECURITY,
    ['find-generic-password', '-s', serviceName(), '-a', providerId, '-w'],
    { encoding: 'utf8', timeout: 15_000 }
  );
  if (result.status === ITEM_NOT_FOUND) return null;
  if (result.status !== 0) {
    throw new ProviderKeychainError(`Keychain read failed (status ${result.status})`);
  }
  const secret = result.stdout.replace(/\r?\n$/, '');
  return secret.length > 0 ? secret : null;
}

export function writeProviderSecret(providerId: string, secret: string): void {
  assertProviderId(providerId);
  assertSecret(secret);
  if (!providerKeychainAvailable()) {
    throw new ProviderKeychainError('macOS Keychain is unavailable');
  }

  // The secret arrives on stdin, never in argv.
  const command = `add-generic-password -U -s ${serviceName()} -a ${providerId} -w ${secret}\n`;
  const result = spawnSync(SECURITY, ['-i'], {
    input: command,
    encoding: 'utf8',
    timeout: 15_000,
  });
  if (result.status !== 0) {
    throw new ProviderKeychainError(`Keychain write failed (status ${result.status})`);
  }
}

export function deleteProviderSecret(providerId: string): void {
  assertProviderId(providerId);
  if (!providerKeychainAvailable()) {
    throw new ProviderKeychainError('macOS Keychain is unavailable');
  }

  const result = spawnSync(
    SECURITY,
    ['delete-generic-password', '-s', serviceName(), '-a', providerId],
    { encoding: 'utf8', timeout: 15_000 }
  );
  if (result.status !== 0 && result.status !== ITEM_NOT_FOUND) {
    throw new ProviderKeychainError(`Keychain delete failed (status ${result.status})`);
  }
}
