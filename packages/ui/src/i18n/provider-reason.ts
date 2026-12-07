/**
 * Catalog keys for the stable provider reason/test codes returned by the
 * desktop bridge. Keep the maps exhaustive so a new code cannot leak a raw
 * identifier into the interface.
 */
import type { AgentProviderTestCode, AgentProviderUnavailableReason } from 'desktop/ipc/contract';
import type { MessageKey } from 'i18n';

export const PROVIDER_REASON_KEYS: Record<AgentProviderUnavailableReason, MessageKey> = {
  'consent-required': 'settings.providerReason.consentRequired',
  'secret-missing': 'settings.providerReason.secretMissing',
  'local-unreachable': 'settings.providerReason.localUnreachable',
  'runtime-not-ready': 'settings.providerReason.runtimeNotReady',
  'no-provider': 'settings.providerReason.noProvider',
  'no-usable-provider': 'settings.providerReason.noUsableProvider',
  'provider-missing': 'settings.providerReason.providerMissing',
  'model-mismatch': 'settings.providerReason.modelMismatch',
};

export type ProviderTestFailureCode = Exclude<AgentProviderTestCode, 'connected'>;

export const PROVIDER_TEST_KEYS: Record<ProviderTestFailureCode, MessageKey> = {
  'secret-missing': 'settings.providerReason.secretMissing',
  unauthorized: 'settings.providerTest.unauthorized',
  'http-error': 'settings.providerTest.httpError',
  unreachable: 'settings.providerTest.unreachable',
};
