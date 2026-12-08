import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { devvit } from '@devvit/start/vite';

export default defineConfig({
  plugins: [react(), tailwind(), devvit()],
  resolve: {
    alias: {
      // Mirrors `paths` in tools/tsconfig.base.json — Vite resolves at
      // build time, TypeScript at type-check time; both must know @shared.
      '@shared': fileURLToPath(new URL('./src/shared', import.meta.url)),
    },
  },
});
