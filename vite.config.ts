import {defineConfig} from 'vitest/config';
import react from '@vitejs/plugin-react';
import {VitePWA} from 'vite-plugin-pwa';
import {createApp} from './server/app.mjs';

const api=createApp();

export default defineConfig({
  server:{host:true},
  test:{environment:'jsdom',include:['src/**/*.test.{ts,tsx}'],setupFiles:['./src/testSetup.ts'],environmentOptions:{jsdom:{url:'https://bobmood.test/'}}},
  plugins:[react(),{
    name:'bobmood-local-speech',
    configureServer(server){server.middlewares.use((request,response,next)=>request.url?.split('?')[0]==='/api/speech'?api(request,response,next):next());},
    configurePreviewServer(server){server.middlewares.use((request,response,next)=>request.url?.split('?')[0]==='/api/speech'?api(request,response,next):next());}
  },VitePWA({
    registerType:'autoUpdate',
    includeManifestIcons:false,
    manifest:{name:'BobMood',short_name:'BobMood',description:'A moment for yourself',start_url:'/',display:'standalone',theme_color:'#f5f6ef',background_color:'#f5f6ef',icons:[{src:'/assets/icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any'}]},
    workbox:{navigateFallbackDenylist:[/^\/api\//,/^\/health$/],globPatterns:['**/*.{html,js,css,svg,woff2,webp}']}
  })]
});