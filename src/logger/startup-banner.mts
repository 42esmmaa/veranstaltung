import { existsSync, readFileSync } from 'node:fs';
import { findPackageJSON } from 'node:module';
import { hostname, release, type } from 'node:os';
import type { Env, Hono } from 'hono';
import { showRoutes } from 'hono/dev';
import { getLogger } from './logger.mts';

const banner = [
  ' __     __                       _        _ _',
  ' \\ \\   / /__ _ __ __ _ _ __  ___| |_ __ _| | |_ _   _ _ __   __ _',
  "  \\ \\ / / _ \\ '__/ _` | '_ \\/ __| __/ _` | | __| | | | '_ \\ / _` |",
  '   \\ V /  __/ | | (_| | | | \\__ \\ || (_| | | |_| |_| | | | | (_| |',
  '    \\_/ \\___|_|  \\__,_|_| |_|___/\\__\\__,_|_|\\__|\\__,_|_| |_|\\__, |',
  '                                                            |___/',
].join('\n');

function readVersion(packageFile: string | URL) {
  const { version } = JSON.parse(readFileSync(packageFile, 'utf8')) as { version: string };
  return version;
}

function printProjectBanner() {
  const honoPackage = findPackageJSON('hono', import.meta.url);
  const honoVersion = honoPackage === undefined ? '' : ` ${readVersion(honoPackage)}`;
  console.log(`\n${banner}\nVeranstaltung 12.2026\nPowered by Hono${honoVersion}\n`);
}

export function printStartupBanner<Environment extends Env>(
  app: Hono<Environment>,
  ports: ReadonlyMap<'HTTP' | 'HTTPS', number>,
) {
  console.log(`config.toml: ${new URL('../config/config.toml', import.meta.url)}`);
  showRoutes(app, { verbose: true });
  const startupLogger = getLogger('app');
  for (const [protocol, port] of ports) {
    startupLogger.info('Der Server ist mit %s und Port %d gestartet', protocol, port);
  }
  printProjectBanner();
  const bannerLogger = getLogger('banner', 'func');
  bannerLogger.info('Node: %s', process.version);
  bannerLogger.info('NODE_ENV: %s', process.env['NODE_ENV'] ?? 'development');
  bannerLogger.info('Rechnername: %s', hostname());
  for (const [protocol, port] of ports) {
    bannerLogger.info('%s: %s://127.0.0.1:%d', protocol, protocol.toLowerCase(), port);
  }
  bannerLogger.info('Betriebssystem: %s (%s)', type(), release());
  bannerLogger.info('Username: %s', process.env['USERNAME'] ?? process.env['USER'] ?? 'unbekannt');
  bannerLogger.info('Docker Container: %s', existsSync('/.dockerenv'));
}
