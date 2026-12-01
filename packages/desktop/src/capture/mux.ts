import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';
import type { CompletedTrack } from './types';

export interface TrackPair {
  video: CompletedTrack;
  audio: CompletedTrack;
}

export interface TrackPairerOptions {
  onPair: (pair: TrackPair) => void;
  onUnpaired: (track: CompletedTrack) => void;
  pairingWindowMs?: number;
  unpairedTimeoutMs?: number;
}

/**
 * Pair the separate audio and video resources of one MSE playback session.
 *
 * The pairing key is page URL + start-time proximity. Douyin starts both tracks
 * within roughly a second; a feed that advances to the next video starts a new
 * pair outside the window. This is a heuristic and is covered by tests.
 */
export class TrackPairer {
  private pending: CompletedTrack[] = [];
  private timer: NodeJS.Timeout | null = null;
  private readonly pairingWindowMs: number;
  private readonly unpairedTimeoutMs: number;

  constructor(private readonly options: TrackPairerOptions) {
    this.pairingWindowMs = options.pairingWindowMs ?? 10_000;
    this.unpairedTimeoutMs = options.unpairedTimeoutMs ?? 30_000;
  }

  add(track: CompletedTrack): void {
    if (track.trackKind === 'av') {
      this.options.onUnpaired(track);
      return;
    }

    const counterpartKind = track.trackKind === 'video' ? 'audio' : 'video';
    const candidates = this.pending.filter(
      (candidate) =>
        candidate.trackKind === counterpartKind &&
        candidate.pageUrl === track.pageUrl &&
        Math.abs(candidate.startedAt - track.startedAt) <= this.pairingWindowMs
    );

    if (candidates.length > 0) {
      const counterpart = candidates.reduce((best, candidate) =>
        Math.abs(candidate.startedAt - track.startedAt) < Math.abs(best.startedAt - track.startedAt)
          ? candidate
          : best
      );
      this.pending = this.pending.filter((candidate) => candidate !== counterpart);

      this.options.onPair({
        video: track.trackKind === 'video' ? track : counterpart,
        audio: track.trackKind === 'audio' ? track : counterpart,
      });
      return;
    }

    this.pending.push(track);
    this.scheduleFlush();
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const pending = this.pending;
    this.pending = [];
    for (const track of pending) this.options.onUnpaired(track);
  }

  dispose(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.pending = [];
  }

  private scheduleFlush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.unpairedTimeoutMs);
  }
}

export interface Muxer {
  mux(video: CompletedTrack, audio: CompletedTrack): Promise<Buffer>;
}

export class FfmpegMuxer implements Muxer {
  constructor(
    private readonly tempDir: string,
    private readonly ffmpegPath: string | null = ffmpegStatic
  ) {}

  async mux(video: CompletedTrack, audio: CompletedTrack): Promise<Buffer> {
    if (!this.ffmpegPath) throw new Error('ffmpeg-static binary is not available');

    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const videoPath = path.join(this.tempDir, `${id}-video.mp4`);
    const audioPath = path.join(this.tempDir, `${id}-audio.mp4`);
    const outputPath = path.join(this.tempDir, `${id}-merged.mp4`);

    await fs.mkdir(this.tempDir, { recursive: true });
    await fs.writeFile(videoPath, video.bytes);
    await fs.writeFile(audioPath, audio.bytes);

    try {
      await runProcess(this.ffmpegPath, [
        '-hide_banner',
        '-y',
        '-i',
        videoPath,
        '-i',
        audioPath,
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        outputPath,
      ]);
      return await fs.readFile(outputPath);
    } finally {
      await Promise.all(
        [videoPath, audioPath, outputPath].map((file) =>
          fs.rm(file, { force: true }).catch(() => undefined)
        )
      );
    }
  }
}

function runProcess(binary: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    let settled = false;
    let timer: NodeJS.Timeout | null = null;

    const finish = (error?: Error): void => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };

    timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(new Error('ffmpeg timed out'));
    }, 120_000);

    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-4_000);
    });
    child.on('error', (error) => finish(error));
    child.on('close', (code) => {
      if (code === 0) finish();
      else finish(new Error(`ffmpeg exited with code ${code}: ${stderr}`));
    });
  });
}
