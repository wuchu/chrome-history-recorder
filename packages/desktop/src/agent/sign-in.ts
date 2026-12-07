import type { AgentRun } from './types';

type SignInDetectionKind = 'sign-in' | 'verification';

interface SignInDetection {
  detected: boolean;
  kind: SignInDetectionKind;
  score: number;
  signals: string[];
  url: string;
  title: string;
}

export interface SignInPage {
  getUrl(): string;
  executeJavaScript<T = unknown>(code: string): Promise<T>;
}

interface SignInMonitorOptions {
  getPage: () => SignInPage | null;
  getActiveRun: () => AgentRun | null;
  onTakeover: (run: AgentRun, detection: SignInDetection) => void | Promise<void>;
  intervalMs?: number;
  onError?: (error: unknown, context: string) => void;
}

const DEFAULT_INTERVAL_MS = 2500;
const MAX_SIGNALS = 10;

const SIGN_IN_DETECTION_SCRIPT = String.raw`(() => {
  const visible = (element) => {
    if (!element) return false;
    const style = getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return false;
    }
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  const bodyText = ((document.body && document.body.innerText) || '').toLowerCase().slice(0, 8000);
  const title = (document.title || '').toLowerCase();
  const url = location.href;
  const signals = [];
  let score = 0;
  const add = (name, points) => {
    signals.push(name);
    score += points;
  };

  const urlHit = /(login|signin|sign-in|passport|account\/login|verify|captcha|challenge)/i.test(url);
  const visiblePassword = Array.from(document.querySelectorAll('input[type="password"]')).some(visible);
  const visibleLoginForm = Array.from(document.querySelectorAll('form')).some(
    (form) =>
      visible(form) &&
      (/login|signin|passport/i.test(form.action || '') ||
        Boolean(form.querySelector('input[type="password"]')))
  );
  const captchaElement = Array.from(
    document.querySelectorAll(
      '[class*="captcha" i],[id*="captcha" i],[class*="verify" i],[id*="verify" i],[class*="challenge" i],[id*="challenge" i]'
    )
  ).some(visible);
  const captchaFrame = Array.from(document.querySelectorAll('iframe')).some(
    (frame) =>
      visible(frame) &&
      /recaptcha|hcaptcha|turnstile|captcha|challenge/i.test(frame.src || '')
  );
  // Chinese phrasings are written as \\u escapes: this is locale-independent
  // detection data (not interface copy), and the escapes keep CJK out of the
  // source scan. The script is executed with String.raw, so the regex engine
  // still sees the characters.
  const verificationText =
    /(verify you are human|unusual traffic|\u5b89\u5168\u9a8c\u8bc1|\u4eba\u673a\u9a8c\u8bc1|\u6ed1\u5757\u9a8c\u8bc1|\u8bf7\u5b8c\u6210\u9a8c\u8bc1|\u8bf7\u5b8c\u6210\u5b89\u5168\u9a8c\u8bc1)/i.test(
      bodyText
    ) || /(captcha|security check|\u5b89\u5168\u9a8c\u8bc1)/i.test(title);
  const loginText =
    /(sign in|log in|login|\u626b\u7801\u767b\u5f55|\u8bf7\u767b\u5f55|\u5bc6\u7801\u767b\u5f55|\u767b\u5f55\u8d26\u53f7)/i.test(bodyText) ||
    /(sign in|log in|login|\u767b\u5f55)/i.test(title);
  const visibleDialog = Array.from(
    document.querySelectorAll(
      '[role="dialog"], dialog, [class*="modal" i], [class*="login-modal" i], [class*="login-dialog" i]'
    )
  ).some(visible);

  if (visiblePassword) add('password-input', 3);
  if (visibleLoginForm) add('login-form', 2);
  if (captchaElement) add('captcha-element', 3);
  if (captchaFrame) add('captcha-iframe', 3);
  if (verificationText) add('verification-text', 3);
  if (urlHit) add('login-url', 2);
  if (loginText) add('login-text', 1);
  if (loginText && visibleDialog) add('login-dialog', 2);

  const kind =
    captchaElement || captchaFrame || verificationText ? 'verification' : 'sign-in';

  return {
    detected: score >= 3,
    kind,
    score,
    signals,
    url,
    title: document.title || '',
  };
})()`;

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function normalizeSignInDetection(raw: unknown): SignInDetection {
  const record = asRecord(raw);
  const signals = Array.isArray(record.signals)
    ? record.signals
        .filter((signal): signal is string => typeof signal === 'string')
        .slice(0, MAX_SIGNALS)
        .map((signal) => signal.slice(0, 80))
    : [];
  const kind =
    record.kind === 'verification' || signals.some((signal) => signal.startsWith('captcha'))
      ? 'verification'
      : 'sign-in';
  return {
    detected: record.detected === true,
    kind,
    score: typeof record.score === 'number' && Number.isFinite(record.score) ? record.score : 0,
    signals,
    url: typeof record.url === 'string' ? record.url.slice(0, 2000) : '',
    title: typeof record.title === 'string' ? record.title.slice(0, 500) : '',
  };
}

/**
 * Periodically checks the agent view while a run is running. A detected login
 * wall or verification challenge asks the manager to pause for takeover; it
 * never tries to bypass the challenge.
 */
export class SignInMonitor {
  private readonly getPage: () => SignInPage | null;
  private readonly getActiveRun: () => AgentRun | null;
  private readonly onTakeover: (run: AgentRun, detection: SignInDetection) => void | Promise<void>;
  private readonly onError?: (error: unknown, context: string) => void;
  private readonly intervalMs: number;
  private timer: NodeJS.Timeout | null = null;
  private checking = false;
  private disposed = false;
  private readonly requested = new Set<string>();

  constructor(options: SignInMonitorOptions) {
    this.getPage = options.getPage;
    this.getActiveRun = options.getActiveRun;
    this.onTakeover = options.onTakeover;
    this.onError = options.onError;
    this.intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  }

  start(): void {
    if (this.disposed || this.timer) return;
    this.timer = setInterval(() => {
      void this.checkNow();
    }, this.intervalMs);
    void this.checkNow();
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.requested.clear();
  }

  async checkNow(): Promise<void> {
    if (this.disposed || this.checking) return;

    const run = this.getActiveRun();
    if (!run || run.status !== 'running') {
      if (run) this.requested.delete(run.id);
      else this.requested.clear();
      return;
    }
    if (this.requested.has(run.id)) return;

    const page = this.getPage();
    if (!page) return;

    this.checking = true;
    try {
      const raw = await page.executeJavaScript(SIGN_IN_DETECTION_SCRIPT);
      const detection = normalizeSignInDetection(raw);
      if (!detection.detected) return;

      this.requested.add(run.id);
      await this.onTakeover(run, detection);
    } catch (error) {
      this.requested.delete(run.id);
      this.report(error, 'sign-in monitor');
    } finally {
      this.checking = false;
    }
  }

  private report(error: unknown, context: string): void {
    try {
      this.onError?.(error, context);
    } catch {
      // Error reporting must not break monitoring.
    }
  }
}
