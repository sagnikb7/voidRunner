import { copyFile, mkdir } from 'node:fs/promises';

const source = new URL('../docs/', import.meta.url);
const destination = new URL('../dist/docs/', import.meta.url);
const files = ['terrain-explorer.html', 'terrain-explorer.css', 'terrain-explorer.js', 'opal-mirror.jpg'];

await mkdir(destination, { recursive: true });
await Promise.all(files.map(file => copyFile(new URL(file, source), new URL(file, destination))));
