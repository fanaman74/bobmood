const upstreamUrl = 'https://openrouter.ai/api/v1/audio/speech';
const tokenPattern = /^Bearer [\w.-]{12,512}$/;
const modelPattern = /^[\w.-]+\/[\w.:-]+$/;
const voicePattern = /^[^\p{C}\p{Zl}\p{Zp}]{1,120}$/u;
// MP3 first. Some models (Gemini TTS) only make WAV or PCM; when OpenRouter says so, the same request is retried as WAV,
// which every browser plays. Uncompressed WAV is about six times larger, hence its larger limit.
const formats = {
  mp3: {accept: 'audio/mpeg', types: ['audio/mpeg', 'audio/mp3', 'application/octet-stream'], type: 'audio/mpeg', max: 8 * 1024 * 1024},
  wav: {accept: 'audio/wav', types: ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave', 'application/octet-stream'], type: 'audio/wav', max: 32 * 1024 * 1024}
};
const wavInstead = detail => /response_format/i.test(detail) && /\bwav\b/i.test(detail);

// Reads at most 4 KB of an upstream error and returns its message, never the request or the key.
async function rejection(upstream, token) {
  if (!upstream.body) return '';
  const reader = upstream.body.getReader();
  const limit = 4096;
  const bytes = new Uint8Array(limit);
  let length = 0;
  try {
    while (length < limit) {
      const {done, value} = await reader.read();
      if (done) break;
      const chunk = value.subarray(0, limit - length);
      bytes.set(chunk, length);
      length += chunk.length;
    }
    if (length === limit) return '';
    const text = new TextDecoder().decode(bytes.subarray(0, length));
    let message = text;
    try {
      const parsed = JSON.parse(text);
      const raw = parsed?.error?.metadata?.raw;
      message = [parsed?.error?.message ?? parsed?.message ?? parsed?.error, typeof raw === 'string' ? raw : undefined].filter(part => typeof part === 'string' && part).join(' · ');
    } catch {}
    return message.replaceAll(token, '[redacted]').replace(/sk-or-[\w.-]+/gi, '[redacted]').replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 300);
  } catch { return ''; }
  finally {
    if (length === limit) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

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
    const {input, model, voice, format: requestedFormat} = req.body ?? {};
    if (typeof input !== 'string' || !input.trim() || input.length > 2400 ||
        typeof model !== 'string' || model.length > 160 || !modelPattern.test(model) ||
        typeof voice !== 'string' || !voice.trim() || !voicePattern.test(voice) ||
        (requestedFormat !== undefined && requestedFormat !== 'wav' && requestedFormat !== 'mp3')) {
      return reply(400, 'Check the speech text, model ID, and voice ID.');
    }
    const cancellation = new AbortController();
    const disconnect = () => { if (!res.writableEnded) cancellation.abort(); };
    res.once('close', disconnect);
    try {
      const token = authorization.slice(7);
      const call = format => fetchSpeech(upstreamUrl, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.any([cancellation.signal, AbortSignal.timeout(25000)]),
        headers: {Authorization: authorization, 'Content-Type': 'application/json', Accept: formats[format].accept},
        body: JSON.stringify({input: input.trim(), model, voice, response_format: format})
      });
      let format = requestedFormat ?? 'mp3';
      let upstream = await call(format);
      let detail;
      if (!upstream.ok && [400, 404, 422].includes(upstream.status)) {
        detail = await rejection(upstream, token);
        if (format === 'mp3' && wavInstead(detail)) { format = 'wav'; detail = undefined; upstream = await call(format); }
      }
      if (!upstream.ok) {
        if ([400, 404, 422].includes(upstream.status)) {
          // A rejected model/voice/format: OpenRouter's own reason is the only useful hint, so pass it on (trimmed, single line).
          detail ??= await rejection(upstream, token);
          console.warn(`Speech request rejected (${upstream.status}) for ${model} / ${voice}${detail ? ': ' + detail : ''}`);
          return res.status(422).json({error: 'OpenRouter could not use this speech model and voice together.' + (detail ? ' OpenRouter: ' + detail : ''), detail});
        }
        await upstream.body?.cancel().catch(() => {});
        switch (upstream.status) {
          case 401: case 403: return reply(401, 'OpenRouter rejected this API key or its permissions.');
          case 402: return reply(402, 'Check your OpenRouter credits or key spending limit.');
          case 429: return reply(429, 'OpenRouter is rate limiting this key. Try again shortly.');
          default: return reply(502, 'OpenRouter did not generate audio. Try again shortly.');
        }
      }
      const mime = upstream.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
      if (!formats[format].types.includes(mime) || !upstream.body) {
        await upstream.body?.cancel().catch(() => {});
        return reply(502, 'The speech model did not return MP3 or WAV audio. Try another model.');
      }
      const reader = upstream.body.getReader();
      const buffers = [];
      let size = 0;
      try {
        for (;;) {
          const {done, value} = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > formats[format].max) {
            await reader.cancel();
            return reply(502, 'The generated audio was too large. Try a shorter exercise.');
          }
          buffers.push(Buffer.from(value));
        }
      } finally { reader.releaseLock(); }
      if (!size) return reply(502, 'OpenRouter returned an empty audio file.');
      return res.set('Content-Type', formats[format].type).send(Buffer.concat(buffers, size));
    } catch (error) {
      if (!cancellation.signal.aborted) {
        return error?.name === 'TimeoutError'
          ? reply(504, 'OpenRouter audio timed out. Try again shortly.')
          : reply(502, 'The local server could not reach OpenRouter.');
      }
    } finally { res.off('close', disconnect); }
  };
}
