import { readFile } from 'node:fs/promises';
import { createServer } from 'node:https';
import { serve } from '@hono/node-server';
import { createApp } from './app.mts';
import { createAccessTokenVerifier } from './security/roles-required.mts';
import { db } from './config/db.mts';
import { getLogger } from './logger/logger.mts';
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
if (tlsCertPath !== undefined || tlsKeyPath !== undefined) {
  if (!tlsCertPath || !tlsKeyPath) {
    throw new Error('TLS_CERT_PATH und TLS_KEY_PATH gemeinsam setzen.');
  }
  const [cert, key] = await Promise.all([readFile(tlsCertPath), readFile(tlsKeyPath)]);
  serve(
    {
      fetch: app.fetch,
      hostname: '127.0.0.1',
      port: 3443,
      createServer,
      serverOptions: { cert, key, minVersion: 'TLSv1.2' },
    },
    () => {
      getLogger('index').info({ port: 3443 }, 'HTTPS-Appserver gestartet.');
    },
  );
}

serve({ fetch: app.fetch, port }, (info) => {
  getLogger('index').info(
    { port: info.port, nodeVersion: process.version },
    'Appserver gestartet.',
  );
});
