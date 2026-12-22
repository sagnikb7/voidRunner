import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve('vite/package.json'))('esbuild');
const result = await build({
  entryPoints: ['tests/engine.test.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  loader: { '.ogg': 'empty', '.wav': 'empty', '.mp3': 'empty' },
});
try {
  await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
