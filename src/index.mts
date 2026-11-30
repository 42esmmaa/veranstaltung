import { serve } from '@hono/node-server';
import { createApp } from './app.mts';
import { createAccessTokenVerifier } from './security/roles-required.mts';
import { db } from './config/db.mts';
import { getLogger } from './logger/logger.mts';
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
const app = createApp(db, verify, undefined, server.metricsEnabled);

serve({ fetch: app.fetch, port }, (info) => {
  getLogger('index').info(
    { port: info.port, nodeVersion: process.version },
    'Appserver gestartet.',
  );
});
