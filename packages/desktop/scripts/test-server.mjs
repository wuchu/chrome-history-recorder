import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import ffmpegStatic from 'ffmpeg-static';

const rootDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const fixturesDir = path.join(rootDir, 'fixtures');
const videoPath = path.join(fixturesDir, 'sample.mp4');
const videoOnlyPath = path.join(fixturesDir, 'video-only.mp4');
const audioOnlyPath = path.join(fixturesDir, 'audio-only.m4a');
const port = Number(process.env.PORT ?? 8899);

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let index = 0; index < buffer.length; index += 1) {
    crc ^= buffer[index];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function makePng(width, height) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const offset = row + 1 + x * 4;
      raw[offset] = Math.floor((x / Math.max(1, width - 1)) * 255);
      raw[offset + 1] = Math.floor((y / Math.max(1, height - 1)) * 255);
      raw[offset + 2] = 180;
      raw[offset + 3] = 255;
    }
  }
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function ensureVideo() {
  if (!ffmpegStatic) throw new Error('ffmpeg-static is unavailable');
  fs.mkdirSync(fixturesDir, { recursive: true });

  if (!fs.existsSync(videoPath)) {
    execFileSync(
      ffmpegStatic,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc=size=320x180:rate=24',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440',
        '-t',
        '12',
        '-pix_fmt',
        'yuv420p',
        '-c:v',
        'libx264',
        '-b:v',
        '300k',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        videoPath,
      ],
      { stdio: 'ignore' }
    );
  }

  if (!fs.existsSync(videoOnlyPath)) {
    execFileSync(ffmpegStatic, ['-y', '-i', videoPath, '-an', '-c', 'copy', videoOnlyPath], {
      stdio: 'ignore',
    });
  }

  if (!fs.existsSync(audioOnlyPath)) {
    execFileSync(ffmpegStatic, ['-y', '-i', videoPath, '-vn', '-c', 'copy', audioOnlyPath], {
      stdio: 'ignore',
    });
  }
}

function pumpFileSlowly(res, filePath, start, end) {
  const fd = fs.openSync(filePath, 'r');
  let position = start;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    try {
      fs.closeSync(fd);
    } catch {
      // Ignore close failures.
    }
  };
  res.on('close', close);

  const chunkSize = 4096;
  const pump = () => {
    if (closed) return;
    if (position > end) {
      close();
      res.end();
      return;
    }
    const size = Math.min(chunkSize, end - position + 1);
    const buffer = Buffer.alloc(size);
    try {
      fs.readSync(fd, buffer, 0, size, position);
    } catch {
      close();
      res.destroy();
      return;
    }
    position += size;
    res.write(buffer);
    setTimeout(pump, 40);
  };
  pump();
}

function serveFile(req, res, filePath, mimeType) {
  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('media file missing');
    return;
  }

  const stat = fs.statSync(filePath);
  const range = req.headers.range;
  const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;

  if (match) {
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
    if (!Number.isFinite(start) || start > end || start >= stat.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    res.writeHead(206, {
      'Content-Type': mimeType,
      'Content-Length': String(end - start + 1),
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
    });
    pumpFileSlowly(res, filePath, start, end);
    return;
  }

  res.writeHead(200, {
    'Content-Type': mimeType,
    'Content-Length': String(stat.size),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  });
  pumpFileSlowly(res, filePath, 0, stat.size - 1);
}

const TEST_PAGE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Capture test page</title></head>
<body>
  <h1>Capture test page</h1>
  <p>Network image:<br><img src="/image.png" width="320" height="200" alt="test png"></p>
  <p>Network video:<br><video src="/video.mp4" controls width="480" preload="none"></video></p>
  <p>MSE-style video track:<br><video id="video-track" src="/media-video-hvc1/track.mp4" controls width="320" preload="none"></video></p>
  <p>MSE-style audio track:<br><audio id="audio-track" src="/media-audio-und-mp4a/track.mp4" controls preload="none"></audio></p>
  <script>
    for (let i = 0; i < 3; i += 1) {
      const img = new Image();
      img.src = '/image.png?dynamic=' + Date.now() + '-' + i;
      document.body.appendChild(img);
    }
  </script>
</body>
</html>`;

ensureVideo();
const png = makePng(320, 200);

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);

  if (url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(TEST_PAGE);
    return;
  }
  if (url.pathname === '/image.png') {
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Content-Length': String(png.length),
      'Cache-Control': 'no-store',
    });
    res.end(png);
    return;
  }
  if (url.pathname === '/video.mp4') {
    serveFile(req, res, videoPath, 'video/mp4');
    return;
  }
  if (url.pathname === '/media-video-hvc1/track.mp4') {
    serveFile(req, res, videoOnlyPath, 'video/mp4');
    return;
  }
  if (url.pathname === '/media-audio-und-mp4a/track.mp4') {
    serveFile(req, res, audioOnlyPath, 'audio/mp4');
    return;
  }
  if (url.pathname === '/echo-headers') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(req.headers));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('not found');
});

server.listen(port, '127.0.0.1', () => {
  console.log(`capture test server on http://127.0.0.1:${port}/`);
  console.log(`sample video: ${videoPath}`);
});
