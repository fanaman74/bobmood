import express from 'express';
import {fileURLToPath} from 'node:url';
import {createSpeechHandler} from './speech.mjs';

export const dist = fileURLToPath(new URL('../dist/', import.meta.url));

export function createApp(fetchSpeech) {
  const app = express();
  app.disable('x-powered-by');
  app.disable('etag');
  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.get('/health', (_req, res) => res.set('Cache-Control', 'no-store').json({ok: true}));
  app.all('/api/speech', express.json({limit: '12kb', strict: true}), createSpeechHandler(fetchSpeech));
  app.use('/api', (_req, res) => res.set('Cache-Control', 'no-store').status(404).json({error: 'Unknown API route.'}));
  app.use(express.static(dist, {setHeaders(res, filename) {
    if (/[\\/]assets[\\/]index-[\w-]+\.(?:css|js)$/.test(filename)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }}));
  app.use((error, _req, res, _next) => {
    const status = error?.type === 'entity.too.large' ? 413 : error?.type === 'entity.parse.failed' ? 400 : 500;
    res.set('Cache-Control', 'no-store').status(status).json({error: status === 413 ? 'The speech request is too large.' : status === 400 ? 'The request body is not valid JSON.' : 'The local server could not complete this request.'});
  });
  return app;
}
