import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Production origin for PrivateGIF; override via SITE_URL env var for staging previews.
  site: process.env.SITE_URL || 'https://privategif.com',
  output: 'static',
  trailingSlash: 'never',
  integrations: [
    react(),
    sitemap(),
  ],
  vite: {
    plugins: [tailwindcss()],
    optimizeDeps: {
      exclude: ['gifsicle-wasm-browser'],
    },
    worker: {
      format: 'es',
    },
  },
});
