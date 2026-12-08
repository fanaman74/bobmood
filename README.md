# BobMood

BobMood is an installable, offline-capable wellbeing app. This repository runs as a standalone website on your computer and can deploy to Railway from GitHub.

## Run locally

Install Node.js 22 or newer. On Windows, double-click **Start BobMood.cmd**. The first launch installs dependencies, builds the app, and opens it in your browser. Keep the window open while you use the site.

On any supported desktop system:

```sh
npm ci
npm test
npm run build
npm start
```

Open [BobMood locally](http://127.0.0.1:4182/). Use this exact address for consistent browser storage. `npm run dev` also supports audio at the URL printed by Vite.

## Exercise narration

BobMood ships narration as static MP3 files in `public/audio/{lang}/`, listed in `public/audio/manifest.json`. Visitors need no key: **Settings > Exercise audio > Built-in recordings** (the default) plays the recording for the exact exercise text and falls back to an installed device voice for that language (for example `nl-BE`) when a recording is missing or cannot load. The other modes are **Device voice**, **Off** and the advanced **OpenRouter narration (live)**.

Live mode generates audio on demand with the visitor's own OpenRouter key through `/api/speech` (OpenRouter charges the key owner). The model and voice are set separately for English, French and Dutch. A language without a live model and voice plays the built-in recording or the device voice instead. Migration keeps the saved playback mode and moves the previous model and voice to the English live voice. Narration sends only the exercise instructions. [OpenRouter speech documentation](https://openrouter.ai/docs/guides/overview/multimodal/tts)

### Voice cues

While the exercise timer runs, short spoken cues follow it so the exercise works with eyes closed. The **Voice cues** checkbox next to the timer turns them on or off. It is on by default, saved as `settings.speech.cues`, and hidden when narration is **Off**.

- Breathing (cyclic sighing, slow breathing, box breathing): the phase name ("Breathe in", "Breathe out", "Hold gently", "Rest") at the start of each phase for the first two cycles, then silence while the pacer continues. Phases under 1.5 seconds (the cyclic-sighing top-up) get no cue.
- Progressive muscle relaxation: the muscle group and "Tense gently for five seconds" at the start of each 15-second round, and "Release for ten seconds" at second 5.
- 5-4-3-2-1 grounding, body scan, self-compassion break and loving-kindness: the timer advances the steps evenly (duration ÷ steps, at least 20 seconds each) and reads each step as it starts. **Previous step** and **Next step** still work and read the chosen step.
- Every timed exercise ends with "Gently come back. Notice how you feel now."

The schedule is the pure module `src/cues.ts`, and `src/useCues.ts` plays the cues. Cues use the same sources as narration: your own recording, then the shipped clip, then the device voice. Device voice mode uses the device voice only. Live OpenRouter mode never makes a request per cue, so it uses the clips and then the device voice. All clips play through one audio element, so a new cue always cuts off the previous one. Pausing or stopping the timer, **Feeling dizzy**, switching exercise, turning cues off and leaving the exercise all stop cue audio at once. Cues never play over the long instructions. Starting the timer stops **Listen to instructions**, and cues are skipped while the instructions play if you start them during the timer.

### Generate the built-in recordings

Voices are set in `audio.config.json` under `languages` (`model`, `voice`, and optional `speed` and `instructions`). Put the key in a `.env` file in the repo root (`OPENROUTER_API_KEY=...`; `.env` is gitignored) or export it in your shell. The scripts never print or store the key.

```sh
npm run audio:generate -- --dry-run          # list what would be generated and the character count; no requests
npm run audio:generate                       # generate missing files for every configured language
npm run audio:generate -- --lang fr          # one language; the other languages stay in the manifest
npm run audio:generate -- --prune            # also delete recordings no current text references
npm run audio:generate -- --force --lang en  # regenerate a language even if its files exist
```

- `audio:generate` records each full exercise narration and every voice cue (30 short clips per language). Cues use the same text-hash manifest, so adding them does not rename existing narration files.
- File names reflect the language, voice settings and text. Forced regeneration also hashes the new MP3 bytes, so it can publish a replacement while deployed files retain their immutable URLs. Rerun `audio:generate` after you edit exercise text, and add `--prune` to remove the old files.
- Only missing files are requested. Failed requests are retried with backoff for rate limits, server errors and timeouts. A failure leaves that text on the device-voice fallback, and the next run retries only the missing files. Files and the manifest are written atomically. Responses must be MP3 audio, and texts over 2,400 characters are refused.
- Cost: the dry run prints the characters per language (at present 65 files per language: about 7,700 characters for English, 9,000 for French and 8,100 for Dutch once a Dutch voice is set). OpenRouter bills per character or token depending on the model; check the model page before running. Running again costs nothing once all files exist.
- Commit `public/audio` (the MP3 files and `manifest.json`). Vite copies it into `dist/audio`, and the Dockerfile builds it into the image.

### Choose a Dutch voice

Dutch is deliberately unset (`"nl": null`) because the default Voxtral model has no Dutch voice. Until it is set, `audio:generate` skips Dutch and the app reads Dutch with the device voice.

1. Run `npm run audio:samples -- --lang nl` to compare Grant, Harper and Sander from Microsoft MAI-Voice 2.1 Flash. The sample MP3s go in `audio-samples/`.
2. To compare other MP3-capable voices, list them with `npm run audio:voices -- --model <id>` and add entries under `samples` in `audio.config.json`.
3. Set `"nl": {"model": "...", "voice": "..."}` under `languages`, then run `npm run audio:generate -- --lang nl --dry-run` and `npm run audio:generate -- --lang nl`.

### Recreate recordings in Settings (this browser only)

Visitors can replace narration with their own OpenRouter key, with no deploy and no admin access:

1. **Settings > Companion mode**: choose OpenRouter or DeepSeek, enter the key, use **Test connection** to list models, choose one, use **Test model** (one neutral prompt, never your own text; reasoning models such as `deepseek-reasoner` are supported), then save. DeepSeek offers chat only, so speech always uses OpenRouter.
2. **Settings > Exercise audio > OpenRouter voices**: enter the OpenRouter key (or reuse the Companion key), use **Test key and list voices** (checks `/api/v1/key` and reads the public speech catalog; models without MP3, such as Gemini TTS, are hidden), pick a model and voice for each language, use **Preview** (a short sample through `/api/speech`, billed to the key), then save. Voices are saved whatever the playback mode is. Dutch has no default voice.
3. **Recreate exercise recordings**: pick a language or all languages with a saved voice, tick recordings (or **Select all**), check the character count and estimated OpenRouter charge, then **Create**. Two requests run at a time. Each success is stored at once, a failure keeps the previous recording and can be retried, and **Stop creating** keeps what is done.

Recordings made this way are stored in this browser's IndexedDB (`bobmood-recordings`, keyed by language and text, without any API key). In **Built-in recordings** mode they play before the shipped file, and they work offline. Device voice and Off modes ignore them. **Erase all local data** deletes them. They are not uploaded, so the deployed recordings and `npm run audio:generate` are unchanged. The `RecordingStore` interface in `src/recordings.ts` is the place for a shared store later.

### Caching and deployment

- The production server sends hashed MP3s with `Cache-Control: public, max-age=31536000, immutable` and supports byte ranges. `manifest.json` is sent with `no-cache`. A missing file under `/audio` returns an uncached 404.
- The service worker does not precache audio. It caches each recording the first time it plays (cache-first, range-request aware, up to 240 files kept for 180 days) and fetches the manifest network-first with an offline fallback. Recordings you have already played work offline.

## Move to Railway through GitHub

1. Create a GitHub repository and push this project’s `main` branch to it.
2. In Railway, create a service from that GitHub repository. The included Dockerfile builds and serves the app. Railway supplies `PORT` and uses `/health` for the deployment readiness check.
3. Generate a Railway domain and open it. Built-in narration works without a key. Enter your OpenRouter key in this browser on the new domain only for live narration. Railway variables are unnecessary: generation runs locally and the MP3 files ship in the image.
4. To carry over history, export the JSON in **Settings > Your data** on the old address, then import it in the same section on the new address. Import merges sessions without copying provider keys or changing preferences.

[Railway GitHub service source](https://docs.railway.com/services) · [Railway health checks](https://docs.railway.com/deployments/healthchecks)

## Meadow audio

The meadow uses an edited loop of [Gentle breeze and birds singing](https://commons.wikimedia.org/wiki/File:Gentle_breeze_and_birds_singing.ogg), a public-domain recording by ezwa. The loop is filtered, crossfaded, and set to a quiet level.
