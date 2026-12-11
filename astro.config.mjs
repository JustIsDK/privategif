import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Placeholder production origin until final domain is purchased; override via SITE_URL env var.
  site: process.env.SITE_URL || 'https://localgif.tools',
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
