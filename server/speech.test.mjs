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
test('rejects a response that is not audio', async t => {
  const {post} = await fixture(t, new Response('{}', {headers:{'Content-Type':'application/json'}}));
  assert.equal((await post(settings)).status, 502);
});
