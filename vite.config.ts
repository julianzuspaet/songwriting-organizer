import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Auf GitHub Pages läuft die App unter /songwriting-organizer/, lokal unter /
export default defineConfig({
  base: process.env.GITHUB_PAGES ? '/songwriting-organizer/' : '/',
  plugins: [react()],
});
