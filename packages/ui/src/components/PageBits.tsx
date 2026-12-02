import type { ReactNode } from 'react';

export function ErrorBanner({ message }: { message: string }) {
  return (
    <p id="error" className="error" hidden={!message}>
      {message}
    </p>
  );
}

export function Muted({ children }: { children: ReactNode }) {
  return <span className="muted">{children}</span>;
}
