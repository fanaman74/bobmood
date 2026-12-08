import {defineConfig} from 'vitest/config';
import react from '@vitejs/plugin-react';
import {VitePWA} from 'vite-plugin-pwa';
import {createApp} from './server/app.mjs';

const api=createApp();

export default defineConfig({
  server:{host:true},
  test:{environment:'jsdom',include:['src/**/*.test.{ts,tsx}','scripts/**/*.test.ts'],setupFiles:['./src/testSetup.ts'],environmentOptions:{jsdom:{url:'https://bobmood.test/'}}},
  plugins:[react(),{
    name:'bobmood-local-speech',
    configureServer(server){server.middlewares.use((request,response,next)=>request.url?.split('?')[0]==='/api/speech'?api(request,response,next):next());},
    configurePreviewServer(server){server.middlewares.use((request,response,next)=>request.url?.split('?')[0]==='/api/speech'?api(request,response,next):next());}
  },VitePWA({
    registerType:'autoUpdate',
    includeManifestIcons:false,
    manifest:{name:'BobMood',short_name:'BobMood',description:'A moment for yourself',start_url:'/',display:'standalone',theme_color:'#f5f6ef',background_color:'#f5f6ef',icons:[{src:'/assets/icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any'}]},
    // Narration MP3s are never precached (each language is several MB); they are cached as they are played.
    workbox:{navigateFallbackDenylist:[/^\/api\//,/^\/health$/,/^\/audio\//],globPatterns:['**/*.{html,js,css,svg,woff2,webp}'],globIgnores:['audio/**'],runtimeCaching:[
      // Hashed names change whenever the words or the voice change, so a cached file is never stale.
      {urlPattern:({url,sameOrigin})=>sameOrigin&&/^\/audio\/(?:en|fr|nl)\/[0-9a-f]{14}\.mp3$/.test(url.pathname),handler:'CacheFirst',options:{cacheName:'bobmood-narration',rangeRequests:true,cacheableResponse:{statuses:[200]},expiration:{maxEntries:240,maxAgeSeconds:60*60*24*180,purgeOnQuotaError:true}}},
      // The manifest says which recordings exist; prefer the network so new recordings show up, fall back to the cached copy offline.
      {urlPattern:({url,sameOrigin})=>sameOrigin&&url.pathname==='/audio/manifest.json',handler:'NetworkFirst',options:{cacheName:'bobmood-narration-manifest',networkTimeoutSeconds:4,cacheableResponse:{statuses:[200]},expiration:{maxEntries:1}}}
    ]}
  })]
});