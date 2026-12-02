import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { pino } from 'pino';
import * as configuration from '../src/config/config.mts';
import { createRouter } from '../src/security/auth-router.mts';
import { token } from '../src/security/keycloak-service.mts';
import { createApp } from '../src/app.mts';
import type { db } from '../src/config/db.mts';

test('QUERY /auth/token prüft Eingaben und liefert Token oder 401 wie die Vorlage', async () => {
  let calls = 0;
  const router = createRouter(async (input) => {
    calls++;
    assert.deepEqual(input, { username: 'veranstalter', password: 'passwort' });
    return { access_token: 'test-token', refresh_token: 'refresh-token' };
  });
  for (const body of [
    'kein JSON',
    'null',
    '[]',
    '{}',
    '{"username":"veranstalter"}',
    '{"username":1,"password":"passwort"}',
  ]) {
    const response = await router.request('/token', { method: 'QUERY', body });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
  }
  assert.equal(calls, 0);
  const response = await router.request('/token', {
    method: 'QUERY',
    body: JSON.stringify({ username: 'veranstalter', password: 'passwort' }),
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Pragma'), 'no-cache');
  assert.deepEqual(await response.json(), {
    access_token: 'test-token',
    refresh_token: 'refresh-token',
  });
  const rejected = await createRouter(async () => undefined).request('/token', {
    method: 'QUERY',
    body: JSON.stringify({ username: 'veranstalter', password: 'falsch' }),
  });
  assert.equal(rejected.status, 401);
  assert.equal((await rejected.json()).detail, 'Fehler beim Authentifizieren');
});

test('Keycloak-Service sendet Formulardaten und behandelt Fehler ohne Weiterleitungen', async () => {
  const config = configuration.ConfigSchema.parse({
    server: {},
    db: {},
    log: {},
    keycloak: {
      issuer: 'http://127.0.0.1:8080/realms/veranstaltung',
      audience: 'veranstaltungs-api',
      jwksUrl: 'http://127.0.0.1:8080/realms/veranstaltung/protocol/openid-connect/certs',
      allowLoopbackHttp: true,
      clientSecret: 'client-secret',
    },
  });
  const configSpy = vi.spyOn(configuration, 'getConfig').mockResolvedValue(config);
  try {
    const result = await token({ username: 'a&b', password: 'x= y' }, async (url, options) => {
      assert.equal(url, 'http://127.0.0.1:8080/realms/veranstaltung/protocol/openid-connect/token');
      assert.equal(options?.redirect, 'error');
      assert.ok(options?.signal);
      const body = options?.body as URLSearchParams;
      assert.equal(body.get('username'), 'a&b');
      assert.equal(body.get('password'), 'x= y');
      assert.equal(body.get('client_secret'), 'client-secret');
      return Response.json({ access_token: 'test-token', expires_in: 300 });
    });
    assert.deepEqual(result, { access_token: 'test-token', expires_in: 300 });
    for (const request of [
      async () => Response.json({ error: 'invalid_grant' }, { status: 400 }),
      async () => Response.json({}),
      async () => new Response('kein JSON'),
      async () => {
        throw new Error('Netzwerkfehler');
      },
    ]) {
      assert.equal(await token({ username: 'a', password: 'b' }, request), undefined);
    }
    config.keycloak.issuer = 'http://fremd.example/realms/veranstaltung';
    assert.equal(
      await token({ username: 'a', password: 'b' }, async () => {
        throw new Error('Darf nicht aufgerufen werden');
      }),
      undefined,
    );
  } finally {
    configSpy.mockRestore();
  }
});

test('Token-Antworten und Passwörter erscheinen nicht in den Request-Logs', async () => {
  const lines: string[] = [];
  const logger = pino(
    { level: 'debug' },
    {
      write: (line) => {
        lines.push(line);
      },
    },
  );
  const config = configuration.ConfigSchema.parse({ server: {}, db: {}, log: {}, keycloak: {} });
  const configSpy = vi.spyOn(configuration, 'getConfig').mockResolvedValue(config);
  try {
    const response = await createApp({} as typeof db, undefined, logger).request('/auth/token', {
      method: 'QUERY',
      body: JSON.stringify({ username: 'privater-nutzer', password: 'privates-passwort' }),
    });
    assert.equal(response.status, 401);
    assert.equal(lines.join('').includes('privater-nutzer'), false);
    assert.equal(lines.join('').includes('privates-passwort'), false);
    assert.ok(lines.join('').includes('/auth/token'));
  } finally {
    configSpy.mockRestore();
  }
});
