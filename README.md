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

## Add exercise narration

1. Open **Settings > Exercise audio** and select **OpenRouter narration**.
2. Enter your OpenRouter API key. If OpenRouter is also your companion provider, use the shared key in **Companion mode**.
3. Preview the voice and save your settings. Select **Listen to instructions** in a guided exercise.

The default speech model is `mistralai/voxtral-mini-tts-2603` with `en_paul_neutral`. Pick an MP3-capable model and a voice it supports if you change the defaults. The key stays encrypted in this browser and is forwarded to OpenRouter for the request. Exercise narration sends the provided practice instructions. Personal reflections and private notes stay out of speech requests. OpenRouter charges the key owner for audio generation. Device voice mode uses installed local voices where your browser exposes them. [OpenRouter speech documentation](https://openrouter.ai/docs/guides/overview/multimodal/tts)

## Move to Railway through GitHub

1. Create a GitHub repository and push this project’s `main` branch to it.
2. In Railway, create a service from that GitHub repository. The included Dockerfile builds and serves the app. Railway supplies `PORT` and uses `/health` for the deployment readiness check.
3. Generate a Railway domain and open it. Enter your OpenRouter key in this browser on the new domain if you want narration. Railway variables are unnecessary for the per-browser key.
4. To carry over history, export the JSON in **Settings > Your data** on the old address, then import it in the same section on the new address. Import merges sessions without copying provider keys or changing preferences.

[Railway GitHub service source](https://docs.railway.com/services) · [Railway health checks](https://docs.railway.com/deployments/healthchecks)

## Meadow audio

The meadow uses an edited loop of [Gentle breeze and birds singing](https://commons.wikimedia.org/wiki/File:Gentle_breeze_and_birds_singing.ogg), a public-domain recording by ezwa. The loop is filtered, crossfaded, and set to a quiet level.
