import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assistantRateLimiter,
  mutationRateLimiter,
  requireJsonContentType,
  safeErrorHandler,
  securityHeadersMiddleware,
  simulationRateLimiter,
} from './src/server/middleware.ts';
import { createApiRouter } from './src/server/routes.ts';

export { assistantRateLimiter, mutationRateLimiter, simulationRateLimiter };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Builds the Express application with hardened security middleware and supply intelligence API routes.
 */
export function createApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);
  app.use(requireJsonContentType);
  app.use(express.json({ limit: '64kb' }));
  app.use('/api', createApiRouter());
  app.use(safeErrorHandler);

  return app;
}

async function startServer(): Promise<void> {
  const app = createApp();
  const port = Number(process.env.PORT ?? 3000);
  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const useStaticDist =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && fs.existsSync(distIndex));

  if (useStaticDist) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(distIndex);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.info(`MedBridge AI server listening on http://localhost:${port}`);
  });
}

const isDirectExecution =
  Boolean(process.argv[1]) && path.resolve(process.argv[1] ?? '') === path.resolve(__filename);

if (isDirectExecution) {
  void startServer();
}
