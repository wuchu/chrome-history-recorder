import fs from 'node:fs';

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowState {
  bounds: WindowBounds;
  maximized: boolean;
  fullscreen: boolean;
}

export interface WindowWorkArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEFAULT_WINDOW_SIZE = { width: 1280, height: 860 } as const;

const MIN_VISIBLE_WIDTH = 200;
const MIN_VISIBLE_HEIGHT = 100;
const MIN_WINDOW_WIDTH = 320;
const MIN_WINDOW_HEIGHT = 200;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function parseBounds(value: unknown): WindowBounds | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const { x, y, width, height } = record;
  if (
    !isFiniteNumber(x) ||
    !isFiniteNumber(y) ||
    !isFiniteNumber(width) ||
    !isFiniteNumber(height) ||
    width < MIN_WINDOW_WIDTH ||
    height < MIN_WINDOW_HEIGHT
  ) {
    return null;
  }
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
  };
}

export function parseWindowState(value: unknown): WindowState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const bounds = parseBounds(record.bounds);
  if (!bounds) return null;
  return {
    bounds,
    maximized: record.maximized === true,
    fullscreen: record.fullscreen === true,
  };
}

export function loadWindowState(filePath: string): WindowState | null {
  try {
    return parseWindowState(JSON.parse(fs.readFileSync(filePath, 'utf8')));
  } catch {
    return null;
  }
}

export function saveWindowState(filePath: string, state: WindowState): boolean {
  try {
    const temporary = `${filePath}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(state), 'utf8');
    fs.renameSync(temporary, filePath);
    return true;
  } catch {
    return false;
  }
}

function overlapSize(
  bounds: WindowBounds,
  workArea: WindowWorkArea
): { width: number; height: number } {
  const width =
    Math.min(bounds.x + bounds.width, workArea.x + workArea.width) - Math.max(bounds.x, workArea.x);
  const height =
    Math.min(bounds.y + bounds.height, workArea.y + workArea.height) -
    Math.max(bounds.y, workArea.y);
  return { width: Math.max(0, width), height: Math.max(0, height) };
}

export function hasEnoughVisibleArea(
  bounds: WindowBounds,
  workAreas: ReadonlyArray<WindowWorkArea>
): boolean {
  return workAreas.some((workArea) => {
    const overlap = overlapSize(bounds, workArea);
    return overlap.width >= MIN_VISIBLE_WIDTH && overlap.height >= MIN_VISIBLE_HEIGHT;
  });
}

function centeredDefaultBounds(primaryWorkArea: WindowWorkArea | null): WindowBounds {
  if (!primaryWorkArea || primaryWorkArea.width <= 0 || primaryWorkArea.height <= 0) {
    return { x: 0, y: 0, ...DEFAULT_WINDOW_SIZE };
  }
  const width = Math.min(DEFAULT_WINDOW_SIZE.width, primaryWorkArea.width);
  const height = Math.min(DEFAULT_WINDOW_SIZE.height, primaryWorkArea.height);
  return {
    x: Math.round(primaryWorkArea.x + (primaryWorkArea.width - width) / 2),
    y: Math.round(primaryWorkArea.y + (primaryWorkArea.height - height) / 2),
    width,
    height,
  };
}

/**
 * `workAreas[0]` is expected to be the primary display's work area; it anchors
 * the default window when no usable saved geometry exists.
 */
export function resolveWindowBounds(
  state: WindowState | null,
  workAreas: ReadonlyArray<WindowWorkArea>
): WindowBounds {
  if (state && hasEnoughVisibleArea(state.bounds, workAreas)) return state.bounds;
  return centeredDefaultBounds(workAreas[0] ?? null);
}
