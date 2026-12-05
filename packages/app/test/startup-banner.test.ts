import { describe, expect, it } from 'vitest';
import { formatStartupBanner } from '../src/startup-banner';

const input = {
  profile: 'development' as const,
  dataHomePath: '/Users/tester/.capture-browser',
  workspacePath: '/Users/tester/.capture-browser/development/workspace',
  source: 'default',
  websocketPort: 9765,
  httpPort: 9766,
};

describe('startup banner', () => {
  it('reports the profile, data home, workspace, and ports', () => {
    const lines = formatStartupBanner(input).join('\n');
    expect(lines).toContain('Profile: development');
    expect(lines).toContain('Data home: /Users/tester/.capture-browser');
    expect(lines).toContain('Workspace: /Users/tester/.capture-browser/development/workspace');
    expect(lines).toContain('source: default');
    expect(lines).toContain('ws://localhost:9765');
    expect(lines).toContain('http://localhost:9766');
    expect(lines).toContain('[DEVELOPMENT] This process does not serve production data.');
  });

  it('does not warn for the production profile', () => {
    const lines = formatStartupBanner({
      ...input,
      profile: 'production',
      websocketPort: 8765,
      httpPort: 8766,
    }).join('\n');
    expect(lines).toContain('Profile: production');
    expect(lines).not.toContain('does not serve production data');
  });

  it('names the desktop face when requested', () => {
    const lines = formatStartupBanner(input, { face: 'desktop' }).join('\n');
    expect(lines).toContain('Face: desktop');
  });
});
