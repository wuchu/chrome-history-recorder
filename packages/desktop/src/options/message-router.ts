import type { BackendRequestResult, BackendState } from '../backend/types';

export interface OptionsBackend {
  request(method: string, params: Record<string, unknown>): Promise<BackendRequestResult>;
  getState(): Promise<BackendState | null>;
}

type OptionsMessage = Record<string, unknown>;

function paramsOf(message: OptionsMessage): Record<string, unknown> {
  const { type: _type, ...params } = message;
  return params;
}

function envelope(result: BackendRequestResult): Record<string, unknown> {
  const data = result.data;
  const spread =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : {};
  return {
    success: result.success !== false,
    data,
    error: result.error,
    ...spread,
  };
}

async function request(
  backend: OptionsBackend,
  method: string,
  params: Record<string, unknown> = {}
): Promise<BackendRequestResult> {
  try {
    return await backend.request(method, params);
  } catch (error) {
    return { success: false, error: String(error) };
  }
}

/**
 * Translate the extension Options UI's chrome.runtime messages into the
 * desktop backend's RPC surface. The UI is reused unchanged; only this
 * adapter knows about the host difference.
 */
export async function routeOptionsMessage(
  message: OptionsMessage,
  backend: OptionsBackend
): Promise<unknown> {
  const type = String(message.type ?? '');
  const params = paramsOf(message);

  switch (type) {
    case 'get-status': {
      const state = await backend.getState();
      const health = await request(backend, 'checkOllamaHealth', {});
      return {
        vfsConnected: state?.status === 'running',
        ollamaAvailable:
          health.success !== false &&
          Boolean((health.data as { available?: unknown } | undefined)?.available),
      };
    }

    case 'isVFSConnected': {
      const state = await backend.getState();
      return { connected: state?.status === 'running' };
    }

    case 'isOllamaAvailable':
    case 'checkOllamaHealth': {
      const result = await request(backend, type, {});
      return {
        available:
          result.success !== false &&
          Boolean((result.data as { available?: unknown } | undefined)?.available),
      };
    }

    case 'getQueueStatus': {
      const [queue, scheduler] = await Promise.all([
        request(backend, 'getQueueStatus', {}),
        request(backend, 'getSchedulerStatus', {}),
      ]);
      const data =
        queue.data && typeof queue.data === 'object' ? (queue.data as Record<string, unknown>) : {};
      const schedulerData = scheduler.success !== false ? scheduler.data : undefined;
      return {
        success: queue.success !== false,
        data: { ...data, scheduler: schedulerData },
        ...data,
        scheduler: schedulerData,
      };
    }

    case 'listFiles':
    case 'list-files': {
      const query =
        message.query && typeof message.query === 'object'
          ? (message.query as Record<string, unknown>)
          : params;
      return envelope(await request(backend, 'listFiles', query));
    }

    case 'getMediaStats': {
      return envelope(await request(backend, 'getStats', {}));
    }

    case 'getThumbnailUrl': {
      const state = await backend.getState();
      const base = state?.httpBaseUrl ?? 'http://localhost:18766';
      const hash = encodeURIComponent(String(message.hash ?? ''));
      const size = encodeURIComponent(String(message.size ?? 'medium'));
      return {
        success: true,
        data: { url: `${base}/files/${hash}/thumbnail?size=${size}` },
      };
    }

    case 'requeueClassification': {
      return envelope(
        await request(backend, 'requeueTask', {
          taskType: 'classify',
          hash: message.hash,
        })
      );
    }

    case 'requeueAllTasks': {
      const taskTypes: unknown[] = Array.isArray(message.taskTypes)
        ? message.taskTypes
        : message.taskType
          ? [message.taskType]
          : ['classify', 'rename'];
      let count = 0;
      for (const taskType of taskTypes) {
        const result = await request(backend, 'requeueAll', { taskType });
        const value = (result.data as { count?: unknown } | undefined)?.count;
        if (typeof value === 'number') count += value;
      }
      return { success: true, data: { count }, count };
    }

    case 'getClassificationControlStatus': {
      return envelope(await request(backend, 'getSchedulerStatus', {}));
    }

    case 'reconnectVFS': {
      return { success: true };
    }

    case 'resetConfig': {
      return {
        success: false,
        error: 'resetConfig is not supported in the desktop console',
      };
    }

    default: {
      if (type.startsWith('capture:')) {
        return {
          success: false,
          error: 'capture messages are not handled by the desktop console',
        };
      }
      return envelope(await request(backend, type, params));
    }
  }
}
