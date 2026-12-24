import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { th4DataModules } from './vite/dataModules.ts';

/** The offline build must leave dist/ as one HTML file, so robots.txt is emitted only for the web build. */
function webRobots(): Plugin {
  return {
    name: 'th4-robots',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: 'User-agent: *\nAllow: /\n',
      });
    },
  };
}

function offlineDropLlmsLink(): Plugin {
  return {
    name: 'th4-offline-llms-link',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(/\s*<link rel="describedby" href="\.\/llms\.txt" \/>/, '');
    },
  };
}

/** Vite inlines a root llms.txt as a data URI. Keep the published file URL. */
function keepLlmsLink(): Plugin {
  return {
    name: 'th4-keep-llms-link',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        return html.replace(
          /<link rel="describedby" href="[^"]+" \/>/,
          '<link rel="describedby" href="./llms.txt" />',
        );
      },
    },
  };
}

// Two production builds share this config:
//   vite build             -> dist/index.html, one file, for offline / file://
//   vite build --mode web  -> dist/web/, code-split modules for static hosting
// Pages and the heavy catalogues are dynamic imports. vite-plugin-singlefile
// turns code splitting off, so the offline build inlines those imports again.
export default defineConfig(({ mode }) => {
  const web = mode === 'web';
  return {
    base: './',
    plugins: web
      ? [th4DataModules(), react(), webRobots(), keepLlmsLink()]
      : [th4DataModules(), react(), viteSingleFile(), offlineDropLlmsLink()],
    build: {
      target: 'es2022',
      outDir: web ? 'dist/web' : 'dist',
      emptyOutDir: true,
      // The catalogues are large on purpose and ship as their own chunks in the web build.
      chunkSizeWarningLimit: web ? 2000 : 100000000,
    },
  };
});
