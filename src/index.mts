import { readFile } from 'node:fs/promises';
import { createServer } from 'node:https';
import { serve, type ServerType } from '@hono/node-server';
import { createApp } from './app.mts';
import { createAccessTokenVerifier } from './security/roles-required.mts';
import { db } from './config/db.mts';
import { developmentConsole, getLogger } from './logger/logger.mts';
import { printStartupBanner } from './logger/startup-banner.mts';
import { createEventCreatedNotification } from './mail/event-created.mts';
import { getConfig } from './config/config.mts';

const { server, keycloak } = await getConfig();
const { port } = server;
const verify =
  keycloak.issuer && keycloak.audience && keycloak.jwksUrl
    ? createAccessTokenVerifier({
        issuer: keycloak.issuer,
        audience: keycloak.audience,
        jwksUrl: keycloak.jwksUrl,
        algorithms: ['RS256'],
        allowLoopbackHttp: keycloak.allowLoopbackHttp,
        keycloakOrganizerRole: 'veranstalter',
      })
    : undefined;
const mailpitPort = process.env['MAILPIT_SMTP_PORT'];
const eventCreated =
  mailpitPort === undefined ? undefined : createEventCreatedNotification(Number(mailpitPort));
const app = createApp(db, verify, undefined, server.metricsEnabled, eventCreated);

const tlsCertPath = process.env['TLS_CERT_PATH'];
const tlsKeyPath = process.env['TLS_KEY_PATH'];
const tlsEnabled = tlsCertPath !== undefined || tlsKeyPath !== undefined;
const listeningPorts = new Map<'HTTP' | 'HTTPS', number>();
const servers: ServerType[] = [];
const logger = getLogger('index');

function reportListening(protocol: 'HTTP' | 'HTTPS', listeningPort: number) {
  if (developmentConsole) {
    listeningPorts.set(protocol, listeningPort);
    if (listeningPorts.size === (tlsEnabled ? 2 : 1)) {
      printStartupBanner(app, listeningPorts);
    }
    return;
  }

  if (protocol === 'HTTPS') {
    logger.info({ port: listeningPort }, 'HTTPS-Appserver gestartet.');
  } else {
    logger.info({ port: listeningPort, nodeVersion: process.version }, 'Appserver gestartet.');
  }
}

if (tlsEnabled) {
  if (!tlsCertPath || !tlsKeyPath) {
    throw new Error('TLS_CERT_PATH und TLS_KEY_PATH gemeinsam setzen.');
  }
  const [cert, key] = await Promise.all([readFile(tlsCertPath), readFile(tlsKeyPath)]);
  servers.push(
    serve(
      {
        fetch: app.fetch,
        hostname: '127.0.0.1',
        port: 3443,
        createServer,
        serverOptions: { cert, key, minVersion: 'TLSv1.2' },
      },
      (info) => reportListening('HTTPS', info.port),
    ),
  );
}

servers.push(serve({ fetch: app.fetch, port }, (info) => reportListening('HTTP', info.port)));

let shuttingDown = false;

async function shutdown() {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  logger.info('Der Server wird heruntergefahren.');
  const timeout = setTimeout(() => {
    logger.error('Das Herunterfahren wurde nach 10 Sekunden abgebrochen.');
    process.exit(1);
  }, 10_000).unref();

  try {
    const closed = await Promise.allSettled(
      servers.map(
        (listener) =>
          new Promise<void>((resolve, reject) => {
            listener.close((error) => (error ? reject(error) : resolve()));
          }),
      ),
    );
    await db.$client.end();
    logger.info('Verbindung mit der DB ist getrennt.');
    for (const result of closed) {
      if (result.status === 'rejected') {
        logger.error({ err: result.reason }, 'Fehler beim Schließen eines Servers.');
        process.exitCode = 1;
      }
    }
  } catch (error) {
    logger.error({ err: error }, 'Fehler beim Trennen der DB-Verbindung.');
    process.exitCode = 1;
  } finally {
    clearTimeout(timeout);
    if (process.connected) {
      process.disconnect?.();
    }
  }
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
if (process.connected) {
  process.on('message', (message) => {
    if (message === 'shutdown') {
      void shutdown();
    }
  });
}
