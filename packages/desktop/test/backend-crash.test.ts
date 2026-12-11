import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseBackendCrashMessage } from '../src/backend/crash-message';
import { BACKEND_CRASH_MARKER } from '../src/backend/crash-message';

vi.mock('electron', () => {
  const children: EventEmitter[] & { last?: () => EventEmitter } = [] as never;
  Object.defineProperty(children, 'last', {
    value: () => children[children.length - 1],
  });
  return {
    app: {
      isPackaged: false,
      getVersion: () => '0.0.0-test',
      getPath: () => '/tmp/multica-backend-crash-test',
    },
    utilityProcess: {
      fork: () => {
        const child = new EventEmitter() as EventEmitter & {
          stdout: null;
          stderr: null;
          pid: number;
          kill: () => void;
        };
        child.stdout = null;
        child.stderr = null;
        child.pid = 4242;
        child.kill = () => setImmediate(() => child.emit('exit', 0));
        children.push(child);
        return child;
      },
    },
    __children: children,
  };
});

describe('parseBackendCrashMessage', () => {
  const valid = {
    type: 'crash',
    record: {
      marker: BACKEND_CRASH_MARKER,
      ts: 1765430000000,
      processRole: 'backend',
      kind: 'uncaughtException',
      errorName: 'Error',
      message: 'db exploded',
      stack: 'Error: db exploded\n at x',
      pid: 99,
    },
  };

  it('accepts a well-formed crash payload', () => {
    expect(parseBackendCrashMessage(valid)).toMatchObject({
      ts: 1765430000000,
      kind: 'uncaughtException',
      errorName: 'Error',
      message: 'db exploded',
      pid: 99,
    });
  });

  it.each([
    ['null', null],
    ['string', 'crash'],
    ['wrong type', { type: 'log', record: valid.record }],
    ['missing marker', { type: 'crash', record: { ...valid.record, marker: 'x' } }],
    ['non-numeric ts', { type: 'crash', record: { ...valid.record, ts: 'now' } }],
    ['missing message', { type: 'crash', record: { ...valid.record, message: 7 } }],
  ])('drops %s payloads', (_name, input) => {
    expect(parseBackendCrashMessage(input)).toBeNull();
  });
});

describe('BackendManager crash intake', () => {
  let recorded: unknown[] = [];

  beforeEach(() => {
    recorded = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function createManager() {
    const crashRuntime = await import('../src/diagnostics/crash-runtime');
    const loggerLike = {
      record: (input: unknown) => {
        recorded.push(input);
        return input;
      },
      recent: () => [],
    };
    void loggerLike;
    vi.spyOn(crashRuntime, 'recordCrash').mockImplementation(((input: unknown) => {
      recorded.push(input);
      return input;
    }) as never);

    const { BackendManager } = await import('../src/backend/backend-process');
    const events: unknown[] = [];
    const manager = new BackendManager({
      wsPort: 1,
      httpPort: 2,
      profile: 'test',
      dataHomePath: '/tmp',
      onEvent: (event) => events.push(event),
    });
    return { manager, events };
  }

  it('records a reported crash and forwards a redacted event', async () => {
    const { manager, events } = await createManager();
    manager.start();
    const electron = (await import('electron')) as unknown as {
      __children: EventEmitter[];
    };
    const child = electron.__children.last();
    expect(child).toBeTruthy();

    child?.emit(
      'message',
      JSON.parse(
        JSON.stringify({
          type: 'crash',
          record: {
            marker: BACKEND_CRASH_MARKER,
            ts: Date.now(),
            kind: 'unhandledRejection',
            errorName: 'Error',
            message: 'token=SECRET crashed',
            stack: 'Error\n at x',
          },
        })
      )
    );

    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      processRole: 'backend',
      kind: 'backend-crash-report',
    });
    const crashEvent = events.find(
      (event) => (event as { event?: string }).event === 'backend:crash'
    ) as { data: { message: string } } | undefined;
    expect(crashEvent).toBeTruthy();
    expect(crashEvent?.data.message).toContain('[redacted]');
    expect(crashEvent?.data.message).not.toContain('SECRET');

    await manager.stop();
  });

  it('records exit-without-report when the child dies silently', async () => {
    const { manager } = await createManager();
    manager.start();
    const electron = (await import('electron')) as unknown as {
      __children: EventEmitter[];
    };
    const child = electron.__children.last();

    child?.emit('exit', 9);
    expect(
      recorded.some((r) => (r as { kind?: string }).kind === 'backend-exit-without-report')
    ).toBe(true);

    await manager.stop();
  });

  it('does not record a crash when the manager is stopped', async () => {
    const { manager } = await createManager();
    manager.start();
    const electron = (await import('electron')) as unknown as {
      __children: EventEmitter[];
    };
    const child = electron.__children.last();
    await manager.stop();
    recorded = [];

    child?.emit('exit', 0);
    expect(recorded).toHaveLength(0);
  });
});
