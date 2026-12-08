import {access} from 'node:fs/promises';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {createServer} from 'node:http';
import {createApp, dist} from './app.mjs';

const port = Number(process.env.PORT ?? 4182);
const host = process.env.HOST ?? (process.env.RAILWAY_ENVIRONMENT ? '0.0.0.0' : '127.0.0.1');
try {
  await access(join(dist, 'index.html'));
} catch {
  console.error('BobMood needs a production build. Run npm run build first.');
  process.exit(1);
}
const server = createServer(createApp());
server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error(`BobMood cannot start because port ${port} is already in use. Stop the server using that port or set PORT to a different value.`);
  } else {
    console.error(`BobMood could not listen on ${host}:${port}: ${error.message}`);
  }
  process.exitCode = 1;
});
server.listen(port, host, () => {
  const address = 'http://' + (host === '0.0.0.0' ? 'localhost' : host) + ':' + server.address().port;
  console.log('BobMood is ready at ' + address);
  if (process.platform === 'win32' && process.env.BOBMOOD_OPEN_BROWSER === '1') {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', address], {windowsHide: true});
  }
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close());
