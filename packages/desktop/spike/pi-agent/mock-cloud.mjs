import http from 'node:http';

export function startMockCloud(apiKey) {
  const stats = {
    requests: 0,
    authOk: false,
    bodyHasKey: false,
    path: null,
    model: null,
    stream: null,
  };

  const server = http.createServer((request, response) => {
    if (request.method !== 'POST' || !request.url?.endsWith('/chat/completions')) {
      response.writeHead(404, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: { message: 'not found' } }));
      return;
    }

    if (request.headers.authorization !== `Bearer ${apiKey}`) {
      response.writeHead(401, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: { message: 'invalid api key' } }));
      return;
    }

    let raw = '';
    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      raw += chunk;
    });
    request.on('end', () => {
      let body = {};
      try {
        body = JSON.parse(raw);
      } catch {
        // Keep the default empty body.
      }

      stats.requests += 1;
      stats.authOk = true;
      stats.bodyHasKey = raw.includes(apiKey);
      stats.path = request.url;
      stats.model = typeof body.model === 'string' ? body.model : null;
      stats.stream = body.stream === true;

      const model = stats.model || 'cloud-probe';
      const created = Math.floor(Date.now() / 1000);

      if (body.stream === true) {
        response.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        });
        const base = { id: 'chatcmpl-spike', object: 'chat.completion.chunk', created, model };
        response.write(
          `data: ${JSON.stringify({
            ...base,
            choices: [
              { index: 0, delta: { role: 'assistant', content: 'cloud-ok' }, finish_reason: null },
            ],
          })}\n\n`
        );
        response.write(
          `data: ${JSON.stringify({
            ...base,
            choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
            usage: { prompt_tokens: 12, completion_tokens: 2, total_tokens: 14 },
          })}\n\n`
        );
        response.end('data: [DONE]\n\n');
        return;
      }

      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({
          id: 'chatcmpl-spike',
          object: 'chat.completion',
          created,
          model,
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: 'cloud-ok' },
              finish_reason: 'stop',
            },
          ],
          usage: { prompt_tokens: 12, completion_tokens: 2, total_tokens: 14 },
        })
      );
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('mock cloud did not bind a TCP port'));
        return;
      }
      resolve({
        server,
        stats,
        port: address.port,
        baseUrl: `http://127.0.0.1:${address.port}/v1`,
      });
    });
  });
}
