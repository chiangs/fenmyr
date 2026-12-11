import fs from 'node:fs';
import { type BuildOptions, build } from 'esbuild';
import { stamp } from './buildStamp.ts';

const host: BuildOptions = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  sourcemap: 'linked',
  logLevel: 'warning',
};

// taken before the bundling, so it describes the source that was bundled
const built = stamp('.', process.env);

await Promise.all([
  build({ ...host, entryPoints: ['src/host/main.ts'], outfile: 'dist/main.cjs' }),
  build({ ...host, entryPoints: ['src/host/preload.ts'], outfile: 'dist/preload.cjs' }),
  build({
    entryPoints: ['src/web/main.ts'],
    outfile: 'web/dist/app.js',
    bundle: true,
    format: 'iife',
    target: 'chrome130',
    minify: true,
    sourcemap: 'linked',
    logLevel: 'warning',
  }),
]);
fs.writeFileSync('dist/build.json', `${JSON.stringify(built, null, 2)}\n`);

// The process kit goes into each process prototype as files, so it is copied as it is, not bundled; the host reads it
// from dist/kit/process. A folder left from an older build is cleared first, so a file the kit dropped is gone.
fs.rmSync('dist/kit', { recursive: true, force: true });
fs.cpSync('src/kit/process', 'dist/kit/process', { recursive: true });

// Prototype previews bundle in the page with esbuild-wasm, and every React prototype runs on this one copy of React,
// so a prototype needs no npm install to show.
fs.copyFileSync('node_modules/esbuild-wasm/esbuild.wasm', 'web/dist/esbuild.wasm');
// Tailwind's browser build makes a prototype's CSS from its classes inside the preview, offline
fs.copyFileSync('node_modules/@tailwindcss/browser/dist/index.global.js', 'web/dist/proto-tailwind.js');
await build({
  stdin: {
    contents: `globalThis.__fenmyrReact = {
      react: require('react'),
      'react-dom': require('react-dom'),
      'react-dom/client': require('react-dom/client'),
      'react/jsx-runtime': require('react/jsx-runtime'),
    };`,
    resolveDir: '.',
    loader: 'js',
  },
  outfile: 'web/dist/proto-react.js',
  bundle: true,
  format: 'iife',
  minify: true,
  target: 'chrome130',
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warning',
});
