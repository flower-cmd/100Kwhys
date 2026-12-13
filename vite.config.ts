import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative base so the PWA works on localhost, GitHub Pages (/100Kwhys/), Netlify, or any subpath
  base: './',
  server: {
    port: 5173,
    host: true,
  },
});
