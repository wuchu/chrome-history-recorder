/**
 * Localization coverage gate.
 *
 * The Settings language selector must never appear over a partially localized
 * interface. `i18n-baseline.json` is the committed result of
 * `scripts/check-i18n-literals.mjs`; reading it at build time means the
 * selector unlocks only when the scan reports zero remaining literals.
 */
import baseline from '../../../../i18n-baseline.json';

export const I18N_COVERAGE_COMPLETE = baseline.total === 0;
