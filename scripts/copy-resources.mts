import { copyFile, mkdir } from 'node:fs/promises';

const configDir = new URL('../dist/config/', import.meta.url);
await mkdir(configDir, { recursive: true });
await copyFile(
  new URL('../src/config/config.toml', import.meta.url),
  new URL('config.toml', configDir),
);
