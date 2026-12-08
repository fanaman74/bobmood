const upstreamUrl = 'https://openrouter.ai/api/v1/audio/speech';
const tokenPattern = /^Bearer [\w.-]{12,512}$/;
const modelPattern = /^[\w.-]+\/[\w.:-]+$/;
const voicePattern = /^[\w.:-]{1,120}$/;
const maxAudioBytes = 8 * 1024 * 1024;

export function createSpeechHandler(fetchSpeech = fetch) {
  return async function speak(req, res) {
    const reply = (status, error) => res.status(status).json({error});
    res.set('Cache-Control', 'no-store');
    if (req.method !== 'POST') {
      res.set('Allow', 'POST');
      return reply(405, 'Use POST for audio requests.');
    }
    const authorization = req.get('authorization') ?? '';
    if (!tokenPattern.test(authorization)) return reply(401, 'Enter a valid OpenRouter API key in Settings.');
    const {input, model, voice} = req.body ?? {};
    if (typeof input !== 'string' || !input.trim() || input.length > 2400 ||
        typeof model !== 'string' || model.length > 160 || !modelPattern.test(model) ||
        typeof voice !== 'string' || !voicePattern.test(voice)) {
      return reply(400, 'Check the speech text, model ID, and voice ID.');
    }
    const cancellation = new AbortController();
    const disconnect = () => { if (!res.writableEnded) cancellation.abort(); };
    res.once('close', disconnect);
    try {
      const upstream = await fetchSpeech(upstreamUrl, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.any([cancellation.signal, AbortSignal.timeout(25000)]),
        headers: {Authorization: authorization, 'Content-Type': 'application/json', Accept: 'audio/mpeg'},
        body: JSON.stringify({input: input.trim(), model, voice, response_format: 'mp3'})
      });
      if (!upstream.ok) {
        await upstream.body?.cancel().catch(() => {});
        switch (upstream.status) {
          case 401: case 403: return reply(401, 'OpenRouter rejected this API key or its permissions.');
          case 402: return reply(402, 'Check your OpenRouter credits or key spending limit.');
          case 429: return reply(429, 'OpenRouter is rate limiting this key. Try again shortly.');
          case 400: case 404: case 422: return reply(422, 'OpenRouter could not use this speech model and voice together.');
          default: return reply(502, 'OpenRouter did not generate audio. Try again shortly.');
        }
      }
      const mime = upstream.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
      if (!['audio/mpeg', 'audio/mp3', 'application/octet-stream'].includes(mime) || !upstream.body) {
        await upstream.body?.cancel().catch(() => {});
        return reply(502, 'The speech model did not return MP3 audio. Try a model that supports MP3.');
      }
      const reader = upstream.body.getReader();
      const buffers = [];
      let size = 0;
      try {
        for (;;) {
          const {done, value} = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > maxAudioBytes) {
            await reader.cancel();
            return reply(502, 'The generated audio was too large. Try a shorter exercise.');
          }
          buffers.push(Buffer.from(value));
        }
      } finally { reader.releaseLock(); }
      if (!size) return reply(502, 'OpenRouter returned an empty audio file.');
      return res.set('Content-Type', 'audio/mpeg').send(Buffer.concat(buffers, size));
    } catch (error) {
      if (!cancellation.signal.aborted) {
        return error?.name === 'TimeoutError'
          ? reply(504, 'OpenRouter audio timed out. Try again shortly.')
          : reply(502, 'The local server could not reach OpenRouter.');
      }
    } finally { res.off('close', disconnect); }
  };
}
