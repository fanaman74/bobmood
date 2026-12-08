import express from 'express';
import {fileURLToPath} from 'node:url';
import {createSpeechHandler} from './speech.mjs';

export const dist = fileURLToPath(new URL('../dist/', import.meta.url));

export function createApp(fetchSpeech, root = dist) {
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
  app.use(express.static(root, {setHeaders(res, filename) {
    if (/[\\/]audio[\\/](?:en|fr|nl)[\\/][0-9a-f]{14}\.mp3$/.test(filename)) {
      // Generated narration: the name is a hash of the words and voice settings, so it never changes in place.
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Content-Type', 'audio/mpeg');
    } else if (/[\\/]assets[\\/]index-[\w-]+\.(?:css|js)$/.test(filename)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }}));
  // A recording or manifest that is not on disk is a plain 404 that nothing caches, so a later deploy can add it.
  app.use('/audio', (_req, res) => res.set('Cache-Control', 'no-store').status(404).type('text/plain').send('Not found'));
  app.use((error, _req, res, _next) => {
    // Static-file client errors (an unsatisfiable Range is 416, a malformed path 400) keep their status; send() already set Content-Range.
    if (!error?.type && Number.isInteger(error?.status) && error.status >= 400 && error.status < 500) {
      return res.set('Cache-Control', 'no-store').status(error.status).type('text/plain').send(error.status === 416 ? 'Range Not Satisfiable' : 'Bad request');
    }
    const status = error?.type === 'entity.too.large' ? 413 : error?.type === 'entity.parse.failed' ? 400 : 500;
    res.set('Cache-Control', 'no-store').status(status).json({error: status === 413 ? 'The speech request is too large.' : status === 400 ? 'The request body is not valid JSON.' : 'The local server could not complete this request.'});
  });
  return app;
}
