import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';
import { afterEach, describe, expect, it } from 'vitest';
import { FfmpegMuxer, TrackPairer, type TrackPair } from '../src/capture/mux';
import type { CompletedTrack, TrackKind } from '../src/capture/types';

const tempDirs: string[] = [];

function makeTrack(
  trackKind: TrackKind,
  startedAt: number,
  pageUrl = 'https://www.douyin.com/video/1'
): CompletedTrack {
  return {
    bytes: Buffer.from(trackKind),
    mimeType: 'video/mp4',
    sourceUrl: `https://example.com/${trackKind}`,
    pageUrl,
    trackKind,
    startedAt,
    via: 'buffer-only',
  };
}

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'desktop-mux-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

describe('TrackPairer', () => {
  it('pairs an audio and video track from the same session', () => {
    const pairs: TrackPair[] = [];
    const unpaired: CompletedTrack[] = [];
    const pairer = new TrackPairer({
      onPair: (pair) => pairs.push(pair),
      onUnpaired: (track) => unpaired.push(track),
    });

    const video = makeTrack('video', 1_000);
    const audio = makeTrack('audio', 1_500);
    pairer.add(video);
    pairer.add(audio);

    expect(pairs).toHaveLength(1);
    expect(pairs[0].video).toBe(video);
    expect(pairs[0].audio).toBe(audio);
    expect(unpaired).toHaveLength(0);
    pairer.dispose();
  });

  it('does not pair tracks from different pages', () => {
    const pairs: TrackPair[] = [];
    const unpaired: CompletedTrack[] = [];
    const pairer = new TrackPairer({
      onPair: (pair) => pairs.push(pair),
      onUnpaired: (track) => unpaired.push(track),
      unpairedTimeoutMs: 10,
    });

    pairer.add(makeTrack('video', 1_000, 'https://www.douyin.com/video/1'));
    pairer.add(makeTrack('audio', 1_100, 'https://www.douyin.com/video/2'));
    pairer.flush();

    expect(pairs).toHaveLength(0);
    expect(unpaired).toHaveLength(2);
    pairer.dispose();
  });

  it('emits a combined track immediately', () => {
    const unpaired: CompletedTrack[] = [];
    const pairer = new TrackPairer({
      onPair: () => undefined,
      onUnpaired: (track) => unpaired.push(track),
    });

    pairer.add(makeTrack('av', 1_000));
    expect(unpaired).toHaveLength(1);
    pairer.dispose();
  });
});

describe('FfmpegMuxer', () => {
  it('muxes separate audio and video tracks into a playable file', async () => {
    if (!ffmpegStatic) throw new Error('ffmpeg-static is unavailable');

    const dir = await makeTempDir();
    const source = path.join(dir, 'source.mp4');
    const videoPath = path.join(dir, 'video.mp4');
    const audioPath = path.join(dir, 'audio.m4a');

    execFileSync(
      ffmpegStatic,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc=size=160x90:rate=10',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440',
        '-t',
        '0.5',
        '-pix_fmt',
        'yuv420p',
        '-c:v',
        'libx264',
        '-c:a',
        'aac',
        source,
      ],
      { stdio: 'ignore' }
    );

    execFileSync(ffmpegStatic, ['-y', '-i', source, '-an', '-c', 'copy', videoPath], {
      stdio: 'ignore',
    });
    execFileSync(ffmpegStatic, ['-y', '-i', source, '-vn', '-c', 'copy', audioPath], {
      stdio: 'ignore',
    });

    const videoTrack: CompletedTrack = {
      bytes: await fs.readFile(videoPath),
      mimeType: 'video/mp4',
      sourceUrl: 'https://example.com/media-video-hvc1/track',
      pageUrl: 'https://www.douyin.com/video/1',
      trackKind: 'video',
      startedAt: 1_000,
      via: 'buffer-only',
    };
    const audioTrack: CompletedTrack = {
      bytes: await fs.readFile(audioPath),
      mimeType: 'video/mp4',
      sourceUrl: 'https://example.com/media-audio-und-mp4a/track',
      pageUrl: 'https://www.douyin.com/video/1',
      trackKind: 'audio',
      startedAt: 1_000,
      via: 'buffer-only',
    };

    const merged = await new FfmpegMuxer(dir, ffmpegStatic).mux(videoTrack, audioTrack);
    expect(merged.length).toBeGreaterThan(1_000);

    const mergedPath = path.join(dir, 'merged.mp4');
    await fs.writeFile(mergedPath, merged);
    const probe = spawnSync(ffmpegStatic, ['-hide_banner', '-i', mergedPath], {
      encoding: 'utf8',
    });
    expect(probe.stderr).toContain('Video:');
    expect(probe.stderr).toContain('Audio:');
  });
});
