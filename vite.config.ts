import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { appearanceHeadScript } from './src/lib/appearance-head';
import { searchVerificationHead } from './scripts/search-verification.mjs';

function preserveFitSdkLicense(): Plugin {
  const licenseFilename = 'react-assets/licenses/garmin-fit-sdk.txt';
  return {
    name: 'preserve-fit-sdk-license',
    renderChunk: {
      order: 'post',
      handler(code, chunk) {
        const sdkModule = Object.keys(chunk.modules).find(id => id.includes('/node_modules/@garmin/fitsdk/'));
        if (!sdkModule) return null;
        const source = readFileSync(sdkModule, 'utf8');
        const notice = source.match(/^\/\/ Copyright [^\r\n]+(?:\r?\n\/\/ [^\r\n]+)*/m)?.[0];
        if (!notice) this.error('Could not find the Garmin FIT SDK copyright notice.');
        const license = readFileSync(new URL('./node_modules/@garmin/fitsdk/LICENSE.txt', import.meta.url));
        this.emitFile({ type: 'asset', fileName: licenseFilename, source: license });
        return { code: `/*!\n${notice}\nFull license: /${licenseFilename}\n*/\n${code}`, map: null };
      },
    },
  };
}

export default defineConfig({
  worker: { format: 'es', plugins: () => [preserveFitSdkLicense()] },
  plugins: [react(), {
    name: 'site-appearance-head',
    transformIndexHtml: (html) => html.replace('<!--site-appearance-->', `<script>${appearanceHeadScript}</script>${searchVerificationHead()}`),
  }],
  build: {
    outDir: 'docs',
    assetsDir: 'react-assets',
    emptyOutDir: true,
    manifest: true,
  },
});
