import { cp, mkdir, rm } from 'node:fs/promises';
import { build } from 'esbuild';

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await build({
  entryPoints: ['src/popup.ts', 'src/background.ts', 'src/url.ts', 'src/github.ts'],
  bundle: true,
  format: 'esm',
  target: 'chrome120',
  outdir: 'dist',
});
await cp('manifest.json', 'dist/manifest.json');
await cp('popup.html', 'dist/popup.html');
await cp('popup.css', 'dist/popup.css');
await cp('README.md', 'dist/README.md');
await cp('icons', 'dist/icons', { recursive: true });
