import type { ChatThread } from 'desktop/ipc/contract';
import { groupThreads } from './view-model';

function PinIcon({ pinned }: { pinned: boolean }) {
  return (
    <svg viewBox="0 0 14 14" width="12" height="12" aria-hidden="true">
      <path
        d="M4.5 1.5h5l-.8 3 2 2v1H8.4L7 12 5.8 7.5H3.3v-1l2-2z"
        fill={pinned ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.1"
      />
    </svg>
  );
}

export interface HistoryDrawerProps {
  open: boolean;
  threads: ChatThread[];
  activeThreadId: string;
  onClose: () => void;
  onSwitch: (id: string) => void;
  onPin: (id: string, pinned: boolean) => void;
  onNew: () => void;
}

export function HistoryDrawer({
  open,
  threads,
  activeThreadId,
  onClose,
  onSwitch,
  onPin,
  onNew,
}: HistoryDrawerProps) {
  if (!open) return null;
  const groups = groupThreads(threads);
  return (
    <div className="chat-drawer-layer" data-testid="chat-drawer">
      <div className="chat-drawer-backdrop" onClick={onClose} />
      <aside className="chat-drawer" role="dialog" aria-label="对话历史">
        <header className="chat-drawer-head">
          <span>对话</span>
          <button type="button" className="chat-icon-button" onClick={onNew} aria-label="新对话">
            新对话
          </button>
        </header>
        <div className="chat-drawer-body">
          {groups.length === 0 ? (
            <div className="chat-drawer-empty">暂无对话</div>
          ) : (
            groups.map((group) => (
              <section className="chat-thread-group" key={group.key}>
                <div className="chat-thread-group-label">{group.label}</div>
                {group.threads.map((thread) => (
                  <div
                    key={thread.id}
                    className={
                      thread.id === activeThreadId ? 'chat-thread-row active' : 'chat-thread-row'
                    }
                    data-testid="chat-thread-row"
                  >
                    <button
                      type="button"
                      className="chat-thread-main"
                      onClick={() => onSwitch(thread.id)}
                      title={thread.title}
                    >
                      {thread.title}
                    </button>
                    <button
                      type="button"
                      className={thread.pinned ? 'chat-thread-pin pinned' : 'chat-thread-pin'}
                      onClick={() => onPin(thread.id, !thread.pinned)}
                      aria-label={thread.pinned ? '取消置顶' : '置顶'}
                    >
                      <PinIcon pinned={thread.pinned} />
                    </button>
                  </div>
                ))}
              </section>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}

export default HistoryDrawer;
