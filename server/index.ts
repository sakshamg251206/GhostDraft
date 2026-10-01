import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();

// In production the compiled server lives in dist/server/server/, next to dist/client/.
if (!config.staticDir) {
  const builtClient = resolve(dirname(fileURLToPath(import.meta.url)), '../../client');
  if (existsSync(builtClient)) config.staticDir = builtClient;
}

const server = createServer(createApp(config));
server.requestTimeout = config.upstreamTimeoutMs + 15_000;

server.listen(config.port, () => {
  console.info(`GhostDraft server listening on http://localhost:${config.port}`);
  console.info(`  model:  ${config.geminiModel}`);
  console.info(
    `  static: ${config.staticDir ?? '(none — API only, use the Vite dev server for the UI)'}`,
  );
  if (!config.geminiApiKey) {
    console.warn(
      '  ⚠ GEMINI_API_KEY is not set — /api/generate will return 503 until it is configured.',
    );
  }
});

function shutdown(signal: string): void {
  console.info(`Received ${signal}, shutting down…`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
