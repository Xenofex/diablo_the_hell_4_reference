import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { th4DataModules } from './vite/dataModules.ts';

// Two production builds share this config:
//   vite build             -> dist/index.html, one file, for offline / file://
//   vite build --mode web  -> dist/web/, code-split modules for static hosting
// Pages and the heavy catalogues are dynamic imports. vite-plugin-singlefile
// turns code splitting off, so the offline build inlines those imports again.
export default defineConfig(({ mode }) => {
  const web = mode === 'web';
  return {
    base: './',
    plugins: web ? [th4DataModules(), react()] : [th4DataModules(), react(), viteSingleFile()],
    build: {
      target: 'es2022',
      outDir: web ? 'dist/web' : 'dist',
      emptyOutDir: true,
      // The catalogues are large on purpose and ship as their own chunks in the web build.
      chunkSizeWarningLimit: web ? 2000 : 100000000,
    },
  };
});
