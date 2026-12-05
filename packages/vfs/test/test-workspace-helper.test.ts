import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { assertWorkspaceAdmitted, readWorkspaceMarker } from '../src/profile';
import { createTestWorkspace } from './helpers/test-workspace';

describe('test workspace helper', () => {
  it('creates an admitted test workspace with ephemeral ports', () => {
    const fixture = createTestWorkspace();
    try {
      const marker = readWorkspaceMarker(fixture.paths.workspacePath);
      expect(marker?.profile).toBe('test');
      expect(fixture.paths.workspacePath.startsWith(fixture.root)).toBe(true);
      expect(fixture.ports).toEqual({ ws: 0, http: 0 });

      const admission = assertWorkspaceAdmitted({
        workspacePath: fixture.paths.workspacePath,
        profile: 'test',
        dataHome: fixture.home,
      });
      expect(admission.marker?.profile).toBe('test');
    } finally {
      fixture.cleanup();
    }
  });

  it('stores files through the returned API', () => {
    const fixture = createTestWorkspace();
    try {
      const result = fixture.api.saveFile({
        buffer: Buffer.from('helper image'),
        mimeType: 'image/png',
        sourceUrl: 'https://example.com/helper.png',
      });
      expect(result.duplicate).toBe(false);
      expect(fixture.api.getFile(result.hash)?.metadata.source_domain).toBe('example.com');
      expect(fs.existsSync(path.join(fixture.paths.workspacePath, 'blobs'))).toBe(true);
    } finally {
      fixture.cleanup();
    }
  });
});
