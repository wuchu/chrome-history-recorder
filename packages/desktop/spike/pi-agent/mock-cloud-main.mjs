import { startMockCloud } from './mock-cloud.mjs';

const apiKey = process.env.PI_SPIKE_MOCK_KEY || 'external-mock-key';
const mock = await startMockCloud(apiKey);

console.log(JSON.stringify({ baseUrl: mock.baseUrl, port: mock.port }));

let closing = false;
const shutdown = () => {
  if (closing) return;
  closing = true;
  mock.server.close(() => process.exit(0));
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
