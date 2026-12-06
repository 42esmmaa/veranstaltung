import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import { cors } from 'hono/cors';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import type { Logger } from 'pino';
import { createHealthRouter } from './admin/health-router.mts';
import { createRouter as createAuthRouter } from './security/auth-router.mts';
import { OrganizerRoleRequired } from './security/errors.mts';
import type { AccessTokenVerifier, Organizer } from './security/roles-required.mts';
import { corsOptions } from './config/cors-options.mts';
import type { db } from './config/db.mts';
import { getLogger, type LoggingVariables } from './logger/logger.mts';
import { requestLogger } from './logger/request-logger.mts';
import { responseTime } from './logger/response-time.mts';
import { createMetrics } from './monitoring/metrics.mts';
import { createProblemDetails } from './problem-details.mts';
import { createImageRouter, imageRequestLimit } from './veranstaltung/router/bild-router.mts';
import { createGraphqlApp } from './veranstaltung/graphql/graphql-app.mts';
import { ValidationError } from './veranstaltung/router/input.mts';
import { createRouter as createVeranstaltungRouter } from './veranstaltung/router/veranstaltung-router.mts';
import {
  createRouter as createVeranstaltungWriteRouter,
  type EventCreated,
} from './veranstaltung/router/veranstaltung-write-router.mts';
import { NotFoundError, StaleVersionError } from './veranstaltung/service/errors.mts';

function databaseCode(error: unknown): unknown {
  if (!(error instanceof Error)) {
    return undefined;
  }
  return 'code' in error ? error.code : databaseCode(error.cause);
}

const securityHeaders = createMiddleware(async (c, next) => {
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'SAMEORIGIN');
  await next();
});

export function createApp(
  database: typeof db,
  verify?: AccessTokenVerifier,
  logger: Logger = getLogger('app'),
  metricsEnabled = false,
  eventCreated?: EventCreated,
) {
  const app = new Hono<{ Variables: LoggingVariables & { organizer: Organizer } }>();
  app.use('*', secureHeaders(), cors(corsOptions), securityHeaders, compress());
  app.use('*', requestLogger(logger), responseTime);
  if (metricsEnabled) {
    const metrics = createMetrics();
    app.use('*', metrics.track);
    app.get('/metrics', metrics.scrape);
  }
  app.use('/veranstaltungen/*', async (c, next) => {
    if (['POST', 'PUT', 'DELETE'].includes(c.req.method)) {
      if (!verify) {
        throw new HTTPException(503, { message: 'Schreibzugriffe sind nicht konfiguriert.' });
      }
      try {
        c.set('organizer', await verify(c.req.header('Authorization') ?? null));
      } catch (error) {
        if (error instanceof OrganizerRoleRequired) {
          throw new HTTPException(403, { message: 'Rolle veranstalter erforderlich.' });
        }
        c.header('WWW-Authenticate', 'Bearer');
        throw new HTTPException(401, { message: 'Gültiges Access-Token erforderlich.' });
      }
    }
    await next();
  });
  const jsonLimit = bodyLimit({
    maxSize: 16_384,
    onError: () => {
      throw new HTTPException(413, { message: 'Request-Body zu groß.' });
    },
  });
  app.use('/veranstaltungen/*', (c, next) => {
    const isImageUpload =
      c.req.method === 'PUT' && /^\/veranstaltungen\/[^/]+\/bild$/.test(c.req.path);
    return (isImageUpload ? imageRequestLimit : jsonLimit)(c, next);
  });

  app.get('/', (c) => c.json({ message: 'Veranstaltungs-API ist bereit' }));
  app.route('/health', createHealthRouter(database));
  app.route('/auth', createAuthRouter());
  app.route('/veranstaltungen', createImageRouter(database));
  app.route('/veranstaltungen', createVeranstaltungRouter(database));
  app.route('/veranstaltungen', createVeranstaltungWriteRouter(database, eventCreated));
  app.route('/', createGraphqlApp(database, verify));

  app.notFound((c) => createProblemDetails(c, 404, 'Ressource nicht gefunden.'));

  app.onError((error, c) => {
    if (error instanceof NotFoundError) {
      return createProblemDetails(c, 404, error.message);
    }
    if (error instanceof StaleVersionError) {
      return createProblemDetails(c, 412, error.message);
    }
    if (error instanceof ValidationError) {
      return createProblemDetails(c, error.status, error.message, error.details);
    }
    if (error instanceof HTTPException) {
      return createProblemDetails(c, error.status, error.message);
    }
    if (databaseCode(error) === '23505') {
      return createProblemDetails(c, 409, 'Ressource existiert bereits.');
    }
    const code = databaseCode(error);
    c.get('requestLogger').error(
      { errorType: error.name, code: typeof code === 'string' ? code : undefined },
      'Anfrage fehlgeschlagen.',
    );
    return createProblemDetails(c, 500, 'Interner Serverfehler.');
  });

  return app;
}
