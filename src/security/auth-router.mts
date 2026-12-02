import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { createProblemDetails } from '../problem-details.mts';
import { token } from './keycloak-service.mts';

const TokenDataSchema = z.object({ username: z.string().min(1), password: z.string().min(1) });

export function createRouter(requestToken: typeof token = token) {
  const router = new Hono();
  router.use('*', bodyLimit({ maxSize: 16_384 }));
  // Hono 4 unterstützt QUERY über on(); die Vorlage verwendet Hono 5 query().
  router.on('QUERY', '/token', async (c) => {
    c.header('Cache-Control', 'no-store');
    c.header('Pragma', 'no-cache');
    const input = TokenDataSchema.safeParse(await c.req.json().catch(() => undefined));
    if (input.success) {
      const result = await requestToken(input.data);
      if (result !== undefined) {
        return c.json(result);
      }
    }
    return createProblemDetails(c, 401, 'Fehler beim Authentifizieren');
  });
  return router;
}
