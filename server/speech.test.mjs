import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {createApp} from './app.mjs';

const key = 'sk-or-v1-mock-test-key';
const settings = {input: 'Keep your eyes open if you like.', model: 'mistralai/voxtral-mini-tts-2603', voice: 'en_paul_neutral'};
async function fixture(t, response) {
  const calls = [];
  const server = createApp(async (url, options) => {
    calls.push({url, options}); return response;
  }).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const root = 'http://127.0.0.1:' + server.address().port;
  const post = (body, authorization = 'Bearer ' + key) => fetch(root + '/api/speech', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', ...(authorization ? {Authorization: authorization} : {})},
    body: JSON.stringify(body)
  });
  return {root, calls, post};
}
test('uses the supplied key and returns uncached MP3 audio', async t => {
  const mp3 = Uint8Array.from([73, 68, 51, 3, 0, 0, 0, 0, 0, 0]);
  const {root, calls, post} = await fixture(t, new Response(mp3, {headers: {'Content-Type': 'audio/mpeg'}}));
  assert.deepEqual(await (await fetch(root + '/health')).json(), {ok:true});
  const result = await post(settings);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.match(result.headers.get('content-type'), /audio\/mpeg/);
  assert.deepEqual(new Uint8Array(await result.arrayBuffer()), mp3);
  assert.equal(calls[0].url, 'https://openrouter.ai/api/v1/audio/speech');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer ' + key);
  assert.deepEqual(JSON.parse(calls[0].options.body), {...settings, response_format:'mp3'});
});
test('requires a personal key and rejects malformed requests without calling OpenRouter', async t => {
  const {calls, post} = await fixture(t);
  assert.equal((await post(settings, '')).status, 401);
  assert.equal((await post({...settings, input:'x'.repeat(2401)})).status, 400);
  assert.equal((await post({...settings, model:'https://example.com/'})).status, 400);
  assert.equal(calls.length, 0);
});
test('reports credit errors without returning upstream details', async t => {
  const {post} = await fixture(t, new Response('upstream private error', {status:402}));
  const result = await post(settings);
  assert.equal(result.status, 402);
  assert.match((await result.json()).error, /credits/);
});
test('passes on the OpenRouter reason when it rejects the model or voice', async t => {
  const {post} = await fixture(t, new Response(JSON.stringify({error: {message: 'Voice nl-NL-X is not supported by this model'}}), {status: 400}));
  const result = await post(settings);
  assert.equal(result.status, 422);
  const body = await result.json();
  assert.equal(body.detail, 'Voice nl-NL-X is not supported by this model');
  assert.match(body.error, /together\. OpenRouter: Voice nl-NL-X/);
});
test('accepts catalog voices with spaces and redacts bare keys from upstream errors', async t => {
  const {calls, post} = await fixture(t, new Response(JSON.stringify({error: {message: `Voice unavailable\nAPI key: ${key}`}}), {status: 422}));
  const result = await post({...settings, model:'bytedance-seed/seed-audio-1-5',voice:'Monkey King'});
  assert.equal(result.status, 422);
  assert.equal(JSON.parse(calls[0].options.body).voice, 'Monkey King');
  const body = await result.json();
  assert.equal(body.detail, 'Voice unavailable API key: [redacted]');
  assert.ok(!body.error.includes(key));
});
test('retries as WAV when the model cannot make MP3, and returns WAV audio', async t => {
  const wav = Uint8Array.from([82, 73, 70, 70, 4, 0, 0, 0, 87, 65, 86, 69]);
  const calls = [];
  const server = createApp(async (url, options) => {
    calls.push(JSON.parse(options.body));
    return calls.length === 1
      ? new Response(JSON.stringify({error: {message: 'response_format "mp3" is not supported by this provider. Supported: pcm, wav.'}}), {status: 400})
      : new Response(wav, {headers: {'Content-Type': 'audio/wav'}});
  }).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const result = await fetch('http://127.0.0.1:' + server.address().port + '/api/speech', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + key}, body: JSON.stringify({...settings, model: 'google/gemini-2.5-flash-tts', voice: 'Kore'})});
  assert.equal(result.status, 200);
  assert.match(result.headers.get('content-type'), /audio\/wav/);
  assert.deepEqual(new Uint8Array(await result.arrayBuffer()), wav);
  assert.deepEqual(calls.map(call => call.response_format), ['mp3', 'wav']);
});
test('rejects a response that is not audio', async t => {
  const {post} = await fixture(t, new Response('{}', {headers:{'Content-Type':'application/json'}}));
  assert.equal((await post(settings)).status, 502);
});
test('requests WAV directly when the chosen model declares WAV-only output', async t => {
  const wav = Uint8Array.from([82, 73, 70, 70, 4, 0, 0, 0, 87, 65, 86, 69]);
  const {calls, post} = await fixture(t, new Response(wav, {headers: {'Content-Type': 'audio/wav'}}));
  const result = await post({...settings, model:'google/gemini-2.5-flash-tts', voice:'Kore', format:'wav'});
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('content-type'), 'audio/wav');
  assert.deepEqual(new Uint8Array(await result.arrayBuffer()), wav);
  assert.deepEqual(calls.map(call => JSON.parse(call.options.body).response_format), ['wav']);
});
test('serves generated narration immutably with ranges, the manifest uncached, and 404s for missing audio', async t => {
  const {mkdtemp, mkdir, writeFile, rm} = await import('node:fs/promises');
  const {tmpdir} = await import('node:os');
  const {join} = await import('node:path');
  const root = await mkdtemp(join(tmpdir(), 'bobmood-audio-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const mp3 = Uint8Array.from([73, 68, 51, 3, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6]);
  await mkdir(join(root, 'audio', 'fr'), {recursive: true});
  await writeFile(join(root, 'audio', 'fr', '0123456789abcd.mp3'), mp3);
  await writeFile(join(root, 'audio', 'manifest.json'), '{"version":1,"languages":{}}');
  const server = createApp(undefined, root).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const full = await fetch(base + '/audio/fr/0123456789abcd.mp3');
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.match(full.headers.get('content-type'), /^audio\/mpeg/);
  assert.equal(full.headers.get('accept-ranges'), 'bytes');
  assert.equal((await full.arrayBuffer()).byteLength, mp3.length);
  const part = await fetch(base + '/audio/fr/0123456789abcd.mp3', {headers: {Range: 'bytes=2-5'}});
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 2-5/' + mp3.length);
  assert.deepEqual([...new Uint8Array(await part.arrayBuffer())], [51, 3, 0, 0]);
  assert.equal((await fetch(base + '/audio/fr/0123456789abcd.mp3', {headers: {Range: 'bytes=99-120'}})).status, 416);
  const manifest = await fetch(base + '/audio/manifest.json');
  assert.equal(manifest.status, 200);
  assert.equal(manifest.headers.get('cache-control'), 'no-cache');
  const missing = await fetch(base + '/audio/nl/fffffffffffff0.mp3');
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('cache-control'), 'no-store');
  assert.equal((await fetch(base + '/audio/../package.json')).status, 404);
});
