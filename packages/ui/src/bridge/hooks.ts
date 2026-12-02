import { useEffect, useRef } from 'react';

type Unsubscribe = () => void;
type Register<T> = (callback: (value: T) => void) => Unsubscribe;

/**
 * Subscribes to a desktop bridge event for the lifetime of the component.
 * The latest handler is used without re-subscribing on every render.
 */
export function useDesktopEvent<T>(register: Register<T>, handler: (value: T) => void): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    return register((value) => handlerRef.current(value));
  }, [register]);
}
