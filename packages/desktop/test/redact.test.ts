import { describe, expect, it } from 'vitest';
import { redactEvent, redactText, redactUrl } from '../src/diagnostics/redact';

describe('redactText', () => {
  it('redacts cookie and authorization headers', () => {
    const text = [
      'Cookie: sessionid=abc; passport_csrf_token=xyz',
      'Authorization: Bearer secret-token',
    ].join('\n');

    const result = redactText(text);
    expect(result).toContain('Cookie: [redacted]');
    expect(result).toContain('Authorization: [redacted]');
    expect(result).not.toContain('abc');
    expect(result).not.toContain('secret-token');
  });

  it('redacts key-value credentials and signed query values', () => {
    const text =
      'password=hunter2 token=abc https://v95.douyinvod.com/x/media-video-hvc1/?a=1&l=2026&x-signature=zzz';

    const result = redactText(text);
    expect(result).toContain('password=[redacted]');
    expect(result).toContain('token=[redacted]');
    expect(result).toContain('l=[redacted]');
    expect(result).toContain('x-signature=[redacted]');
    expect(result).not.toContain('hunter2');
    expect(result).not.toContain('zzz');
  });

  it('redacts api_key style credentials in free text', () => {
    const result = redactText('failed with api_key=sk-abcdef and APIKEY=zzz2');
    expect(result).toContain('api_key=[redacted]');
    expect(result).not.toContain('sk-abcdef');
    expect(result).not.toContain('zzz2');
  });
});

describe('redactUrl', () => {
  it('keeps origin and path but drops signed query and fragment', () => {
    expect(
      redactUrl('https://v95.douyinvod.com/x/media-video-hvc1/?a=1&l=2026&x-signature=zzz#frag')
    ).toBe('https://v95.douyinvod.com/x/media-video-hvc1/?[redacted]#[redacted]');

    expect(redactUrl('https://example.com/a.png')).toBe('https://example.com/a.png');
    expect(redactUrl('data:image/png;base64,AAAA')).toBe('data:[redacted]');
  });
});

describe('redactEvent', () => {
  it('redacts sensitive keys, URLs, and free text recursively', () => {
    const event = {
      kind: 'file:captured',
      hash: 'abc',
      size: 42,
      sourceUrl: 'https://example.com/a.png?token=zzz',
      headers: { cookie: 'sessionid=abc', 'content-type': 'image/png' },
      password: 'hunter2',
      note: 'Authorization: Bearer abc',
      nested: { sessionid: 'abc', safe: 'ok' },
    };

    const result = redactEvent(event);
    expect(result.kind).toBe('file:captured');
    expect(result.hash).toBe('abc');
    expect(result.size).toBe(42);
    expect(result.sourceUrl).toBe('https://example.com/a.png?[redacted]');
    expect(result.headers.cookie).toBe('[redacted]');
    expect(result.headers['content-type']).toBe('image/png');
    expect(result.password).toBe('[redacted]');
    expect(result.note).toBe('Authorization: [redacted]');
    expect(result.nested.sessionid).toBe('[redacted]');
    expect(result.nested.safe).toBe('ok');
  });
});
