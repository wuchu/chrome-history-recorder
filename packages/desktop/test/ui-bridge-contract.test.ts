import { expectTypeOf, test } from 'vitest';
import type { DesktopApi } from '../../ui/src/bridge/types';

type PreloadApi = (typeof import('../src/preload'))['api'];

test('desktop preload satisfies the UI bridge contract', () => {
  expectTypeOf<PreloadApi>().toMatchTypeOf<DesktopApi>();
});
