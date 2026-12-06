import assert from 'node:assert/strict';
import { test } from 'vitest';
import { pino } from 'pino';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createApp } from '../src/app.mts';
import { ConfigSchema } from '../src/config/config.mts';
import { OrganizerRoleRequired } from '../src/security/errors.mts';
import { createAccessTokenVerifier } from '../src/security/roles-required.mts';
import type { db } from '../src/config/db.mts';
import { eventQuery, readExpectedVersion } from '../src/veranstaltung/router/input.mts';
import { createPage } from '../src/veranstaltung/router/page.mts';
import { createPageable } from '../src/veranstaltung/service/pageable.mts';
import { OrtSchema } from '../src/veranstaltung/validation/ort-validation.mts';
import { TicketSchema } from '../src/veranstaltung/validation/ticket-validation.mts';
import { VeranstaltungSchema } from '../src/veranstaltung/validation/veranstaltung-validation.mts';
import { createGraphqlApp } from '../src/veranstaltung/graphql/graphql-app.mts';

test('Konfiguration validiert Port, Log-Level, boolesche Werte und vollständige OIDC-Daten', () => {
  const defaults = { server: {}, db: {}, keycloak: {}, log: {} };
  assert.deepEqual(ConfigSchema.parse(defaults), {
    server: { port: 3000, metricsEnabled: false },
    db: { url: '' },
    keycloak: {
      issuer: '',
      audience: '',
      jwksUrl: '',
      clientId: 'veranstaltungs-cli',
      clientSecret: '',
      allowLoopbackHttp: false,
    },
    log: { level: 'info' },
  });
  for (const port of [0, 65_536, 1.5, Number.NaN]) {
    assert.equal(ConfigSchema.safeParse({ ...defaults, server: { port } }).success, false);
  }
  assert.equal(ConfigSchema.safeParse({ ...defaults, log: { level: 'unbekannt' } }).success, false);
  assert.equal(
    ConfigSchema.safeParse({ ...defaults, server: { metricsEnabled: 'false' } }).success,
    false,
  );
  assert.equal(
    ConfigSchema.safeParse({ ...defaults, keycloak: { issuer: 'https://issuer.example' } }).success,
    false,
  );
  assert.equal(
    ConfigSchema.safeParse({
      ...defaults,
      keycloak: {
        issuer: 'https://issuer.example',
        audience: 'veranstaltung',
        jwksUrl: 'https://issuer.example/jwks',
      },
    }).success,
    true,
  );
});

test('REST lehnt nicht autorisierte und ungültige Schreibanfragen vor dem DB-Zugriff ab', async () => {
  const database = {} as typeof db;
  const disabled = createApp(database);
  const unavailable = await disabled.request('/veranstaltungen', { method: 'POST' });
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('Content-Type'), 'application/problem+json');
  assert.equal((await unavailable.json()).status, 503);
  const routes = createApp(database, async (authorization) => {
    if (authorization === 'Bearer reader') {
      throw new OrganizerRoleRequired();
    }
    if (authorization !== 'Bearer test') {
      throw new Error('Ungültig');
    }
    return { subject: 'owner' };
  });
  const unauthorized = await routes.request('/veranstaltungen/1/tickets', { method: 'POST' });
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.headers.get('WWW-Authenticate'), 'Bearer');
  assert.equal(unauthorized.headers.get('Content-Type'), 'application/problem+json');
  assert.equal((await unauthorized.json()).status, 401);
  const forbidden = await routes.request('/veranstaltungen', {
    method: 'POST',
    headers: { Authorization: 'Bearer reader' },
  });
  assert.equal(forbidden.status, 403);
  assert.deepEqual(await forbidden.json(), {
    type: 'about:blank',
    title: 'Forbidden',
    status: 403,
    detail: 'Rolle veranstalter erforderlich.',
  });
  const response = await routes.request('/veranstaltungen', {
    method: 'POST',
    headers: { Authorization: 'Bearer test', 'Content-Type': 'application/json' },
    body: JSON.stringify({ titel: 'Test', datum: '2027-02-30T12:00:00Z' }),
  });
  assert.equal(response.status, 422);
  assert.equal(response.headers.get('Content-Type'), 'application/problem+json');
  const failure = await response.json();
  assert.equal(failure.status, 422);
  assert.equal(failure.title, 'Unprocessable Content');
  assert.equal(failure.detail, 'Ungültige Eingaben.');
  assert.deepEqual(
    failure.errors.map(({ feld }: { feld: string }) => feld),
    ['datum', 'kategorie', 'preis'],
  );
  const query = await routes.request('/veranstaltungen?ab=morgen');
  assert.equal(query.status, 400);
  assert.deepEqual(
    (await query.json()).errors.map(({ feld }: { feld: string }) => feld),
    ['ab'],
  );
  const path = await routes.request('/veranstaltungen/1/tickets/0');
  assert.equal(path.status, 400);
  assert.equal((await path.json()).errors[0].feld, 'ticketId');
  for (const [body, contentType, status] of [
    ['kein JSON', 'application/json', 400],
    ['{}', 'text/plain', 415],
    [JSON.stringify({ titel: 'a'.repeat(16_384) }), 'application/json', 413],
  ] as const) {
    const invalidBody = await routes.request('/veranstaltungen', {
      method: 'POST',
      headers: { Authorization: 'Bearer test', 'Content-Type': contentType },
      body,
    });
    assert.equal(invalidBody.status, status);
    assert.equal(invalidBody.headers.get('Content-Type'), 'application/problem+json');
    assert.equal((await invalidBody.json()).status, status);
  }
  for (const [etag, status] of [
    [undefined, 428],
    ['W/"0"', 400],
    ['"2147483648"', 400],
  ] as const) {
    const headers = new Headers({ Authorization: 'Bearer test' });
    if (etag !== undefined) {
      headers.set('If-Match', etag);
    }
    const result = await routes.request('/veranstaltungen/1', { method: 'PUT', headers });
    assert.equal(result.status, status);
    assert.equal(result.headers.get('Content-Type'), 'application/problem+json');
    assert.equal((await result.json()).status, status);
  }
});

test('REST prüft Accept bei Suche und Einzelabruf wie die Dozentenvorlage', async () => {
  const app = createApp({} as typeof db, undefined, pino({ level: 'silent' }));
  for (const path of ['/veranstaltungen?ab=morgen', '/veranstaltungen/ungueltig']) {
    for (const accept of ['application/xml', 'text/plain']) {
      const response = await app.request(path, { headers: { Accept: accept } });
      assert.equal(response.status, 406);
      assert.equal(await response.text(), '');
    }
    for (const accept of [undefined, '*/*', 'application/json', 'APPLICATION/JSON', 'text/html']) {
      const response = await app.request(path, {
        headers: accept === undefined ? {} : { Accept: accept },
      });
      assert.equal(response.status, 400);
    }
  }
});

test('REST liefert Problem Details für fehlende Routen und interne Fehler', async () => {
  const unknown = await createApp({} as typeof db).request('/unbekannt');
  assert.equal(unknown.status, 404);
  assert.equal(unknown.headers.get('Content-Type'), 'application/problem+json');
  assert.deepEqual(await unknown.json(), {
    type: 'about:blank',
    title: 'Not Found',
    status: 404,
    detail: 'Ressource nicht gefunden.',
  });
  const logger = pino({ level: 'silent' });
  for (const [error, status, detail] of [
    [new Error('Interne Datenbankinformationen'), 500, 'Interner Serverfehler.'],
    [
      new Error('Abfrage fehlgeschlagen', {
        cause: Object.assign(new Error('Interner SQL-Fehler'), { code: '23505' }),
      }),
      409,
      'Ressource existiert bereits.',
    ],
  ] as const) {
    const database = {
      query: {
        veranstaltung: {
          findFirst: async () => {
            throw error;
          },
        },
      },
    } as unknown as typeof db;
    const response = await createApp(database, undefined, logger).request('/veranstaltungen/1');
    assert.equal(response.status, status);
    assert.equal(response.headers.get('Content-Type'), 'application/problem+json');
    const problem = await response.json();
    assert.equal(problem.status, status);
    assert.equal(problem.detail, detail);
    assert.equal(JSON.stringify(problem).includes('Interne Datenbankinformationen'), false);
    assert.equal(JSON.stringify(problem).includes('Interner SQL-Fehler'), false);
  }
});

test('Pino protokolliert REST und GraphQL mit Request-ID ohne sensible Eingaben', async () => {
  const entries: Record<string, unknown>[] = [];
  const logger = pino(
    { level: 'debug' },
    {
      write: (chunk) => {
        entries.push(JSON.parse(chunk));
      },
    },
  );
  const secret = 'nur-fuer-diesen-test-geheim';
  const database = {
    query: {
      veranstaltung: {
        findFirst: async () => {
          throw new Error(secret);
        },
      },
    },
  } as unknown as typeof db;
  const app = createApp(database, undefined, logger);
  const responses = [];
  responses.push(
    await app.request(`/unbekannt/${secret}?password=${secret}`, {
      headers: {
        Authorization: `Bearer ${secret}`,
        Cookie: `session=${secret}`,
        'X-Request-Id': secret,
      },
    }),
  );
  responses.push(await app.request('/veranstaltungen/1'));
  responses.push(
    await app.request('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
      body: JSON.stringify({
        query: 'query($id: ID!) { veranstaltung(id: $id) { id } }',
        variables: { id: '1', password: secret },
      }),
    }),
  );
  assert.deepEqual(
    responses.map((response) => response.status),
    [404, 500, 200],
  );
  const ids = responses.map((response) => response.headers.get('X-Request-Id'));
  assert.equal(new Set(ids).size, responses.length);
  for (const id of ids) {
    assert.match(id ?? '', /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/);
    const completed = entries.find(
      (entry) => entry['requestId'] === id && entry['msg'] === 'Anfrage abgeschlossen.',
    );
    assert.ok(completed);
    assert.equal(typeof completed['durationMs'], 'number');
  }
  assert.ok(entries.some((entry) => entry['requestId'] === ids[1] && entry['level'] === 50));
  assert.ok(entries.some((entry) => entry['requestId'] === ids[2] && entry['errorCount'] === 1));
  assert.equal(JSON.stringify(entries).includes(secret), false);
});

test('Zod normalisiert gültige Werte und prüft die fachlichen Grenzen', () => {
  const event = {
    titel: ' Jazz ',
    datum: '2027-02-01T19:00:00+01:00',
    kategorie: 'KONZERT',
    preis: '12.50',
  };
  assert.deepEqual(VeranstaltungSchema.parse(event), {
    ...event,
    titel: 'Jazz',
    datum: new Date('2027-02-01T18:00:00Z'),
    schlagwoerter: [],
  });
  for (const patch of [{ preis: '1.001' }, { schlagwoerter: [1] }, { kategorie: 'UNBEKANNT' }]) {
    assert.equal(VeranstaltungSchema.safeParse({ ...event, ...patch }).success, false);
  }
  assert.equal(
    OrtSchema.safeParse({ name: 'Halle', strasse: 'Markt 1', plz: '12345' }).success,
    false,
  );
  assert.equal(
    TicketSchema.safeParse({ bezeichnung: 'Standard', preis: '12.50', kontingent: -1 }).success,
    false,
  );
  assert.deepEqual(eventQuery.parse({ q: ' Jazz ' }), { q: 'Jazz' });
});

test('REST weist zusätzliche Body-Felder wie die Dozentenvorlage zurück', async () => {
  const app = createApp(
    {} as typeof db,
    async () => ({ subject: 'owner' }),
    pino({ level: 'silent' }),
  );
  const event = {
    titel: 'Jazzabend',
    datum: '2027-02-01T19:00:00+01:00',
    kategorie: 'KONZERT',
    preis: '12.50',
  };
  const place = { name: 'Halle', strasse: 'Markt 1', plz: '12345', stadt: 'Karlsruhe' };
  const ticket = { bezeichnung: 'Standard', preis: '12.50', kontingent: 10 };
  for (const [path, method, body] of [
    ['/veranstaltungen', 'POST', event],
    ['/veranstaltungen/1', 'PUT', event],
    ['/veranstaltungen/1/ort', 'PUT', place],
    ['/veranstaltungen/1/tickets', 'POST', ticket],
    ['/veranstaltungen/1/tickets/1', 'PUT', ticket],
  ] as const) {
    const response = await app.request(path, {
      method,
      headers: {
        Authorization: 'Bearer test',
        'Content-Type': 'application/json',
        'If-Match': '"0"',
      },
      body: JSON.stringify({ ...body, veranstalterId: 'spoofed' }),
    });
    assert.equal(response.status, 422);
    assert.equal(response.headers.get('Content-Type'), 'application/problem+json');
    const problem = await response.json();
    assert.equal(problem.status, 422);
    assert.equal(problem.errors[0].feld, 'body');
    assert.ok(problem.errors[0].nachricht.includes('veranstalterId'));
  }
});

test('Seiteneinteilung verwendet die Vorgaben der Dozentenvorlage', () => {
  assert.deepEqual(createPageable({}), { number: 0, size: 5 });
  assert.deepEqual(createPageable({ number: '2', size: '10' }), { number: 1, size: 10 });
  for (const number of ['0', '-1', '1.5', 'abc', 'Infinity', '9007199254740992']) {
    assert.equal(createPageable({ number }).number, 0);
  }
  for (const size of ['0', '-1', '101', '1.5', 'abc']) {
    assert.equal(createPageable({ size }).size, 5);
  }
  assert.equal(createPageable({ number: '2147483648', size: '100' }).number, 0);
  assert.deepEqual(
    createPage({ content: ['Treffer'], totalElements: 11 }, { number: 2, size: 5 }),
    {
      content: ['Treffer'],
      page: { number: 2, size: 5, totalElements: 11, totalPages: 3 },
    },
  );
});

test('Globale Sicherheitsheader gelten auch für REST- und GraphQL-Fehler', async () => {
  const app = createApp({} as typeof db, undefined, pino({ level: 'silent' }));
  const graphql = await app.request('/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: '{ unbekanntesFeld }' }),
  });
  const responses = [
    await app.request('/health'),
    await app.request('/unbekannt'),
    await app.request('/veranstaltungen', { method: 'POST' }),
    await app.request('/veranstaltungen/ungueltig'),
  ];
  assert.deepEqual(
    responses.slice(0, 4).map((response) => response.status),
    [200, 404, 503, 400],
  );
  assert.ok(Array.isArray((await graphql.json()).errors));
  for (const response of [...responses, graphql]) {
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(response.headers.get('X-Frame-Options'), 'SAMEORIGIN');
    assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
    assert.ok(response.headers.has('Strict-Transport-Security'));
  }
});

test('CORS erlaubt die Ursprünge der Vorlage und beantwortet Preflights vor der Anmeldung', async () => {
  const app = createApp({} as typeof db, undefined, pino({ level: 'silent' }));
  for (const origin of [
    'https://localhost:4200',
    'https://localhost:5173',
    'https://localhost:8843',
  ]) {
    for (const path of ['/veranstaltungen/1', '/graphql']) {
      const response = await app.request(path, {
        method: 'OPTIONS',
        headers: {
          Origin: origin,
          'Access-Control-Request-Method': 'PUT',
          'Access-Control-Request-Headers': 'authorization,content-type,if-match,if-none-match',
        },
      });
      assert.equal(response.status, 204);
      assert.equal(await response.text(), '');
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
      assert.equal(
        response.headers.get('Access-Control-Allow-Methods'),
        'GET,HEAD,POST,PUT,DELETE,QUERY',
      );
      assert.equal(response.headers.get('Access-Control-Max-Age'), '86400');
      const allowed = response.headers
        .get('Access-Control-Allow-Headers')
        ?.toLowerCase()
        .split(',');
      for (const header of ['authorization', 'content-type', 'if-match', 'if-none-match']) {
        assert.ok(allowed?.includes(header));
      }
      assert.equal(response.headers.get('Access-Control-Allow-Credentials'), null);
    }
  }
  const forbiddenOrigin = await app.request('/health', {
    headers: { Origin: 'https://fremd.example' },
  });
  assert.equal(forbiddenOrigin.headers.get('Access-Control-Allow-Origin'), null);
  const unauthorized = await app.request('/veranstaltungen', {
    method: 'POST',
    headers: { Origin: 'https://localhost:5173' },
  });
  assert.equal(unauthorized.status, 503);
  assert.equal(unauthorized.headers.get('Access-Control-Allow-Origin'), 'https://localhost:5173');
  const exposed = unauthorized.headers.get('Access-Control-Expose-Headers')?.split(',');
  assert.ok(exposed?.includes('ETag'));
  assert.ok(exposed?.includes('Location'));
  assert.ok(unauthorized.headers.get('Vary')?.includes('Origin'));
});

test('Komprimierung liefert gzip und erhält die starken Veranstaltungs-ETags', async () => {
  const row = { id: 1, version: 0, titel: 'Jazzabend' };
  const database = {
    query: { veranstaltung: { findFirst: async () => row } },
  } as unknown as typeof db;
  const app = createApp(database, undefined, pino({ level: 'silent' }));
  const plain = await app.request('/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://localhost:5173' },
    body: JSON.stringify({ query: '{ __typename }' }),
  });
  const compressed = await app.request('/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Encoding': 'gzip',
      Origin: 'https://localhost:5173',
    },
    body: JSON.stringify({ query: '{ __typename }' }),
  });
  assert.equal(compressed.status, 200);
  assert.equal(compressed.headers.get('Content-Encoding'), 'gzip');
  assert.equal(plain.headers.get('Content-Encoding'), null);
  const decoded = new Response(compressed.body?.pipeThrough(new DecompressionStream('gzip')));
  assert.deepEqual(await decoded.json(), await plain.json());
  const vary = compressed.headers.get('Vary');
  assert.ok(vary?.includes('Accept-Encoding'));
  assert.ok(vary?.includes('Origin'));

  const found = await app.request('/veranstaltungen/1', {
    headers: { 'Accept-Encoding': 'gzip' },
  });
  assert.equal(found.status, 200);
  assert.equal(found.headers.get('Content-Encoding'), null);
  assert.equal(found.headers.get('Cache-Control'), 'no-transform');
  assert.equal(found.headers.get('ETag'), '"0"');
  assert.equal(readExpectedVersion(found.headers.get('ETag') ?? undefined), 0);
  assert.deepEqual(await found.json(), row);
  const cached = await app.request('/veranstaltungen/1', {
    headers: { 'Accept-Encoding': 'gzip', 'If-None-Match': '"0"' },
  });
  assert.equal(cached.status, 304);
  assert.equal(cached.headers.get('ETag'), '"0"');
  assert.equal(cached.headers.get('Content-Encoding'), null);
  assert.equal(await cached.text(), '');
});

test('Startseite und Health-Routen sind ohne Anmeldung und Datenbankzugriff erreichbar', async () => {
  const app = createApp({} as typeof db);
  for (const [path, body] of [
    ['/', { message: 'Veranstaltungs-API ist bereit' }],
    ['/health', { status: 'ok' }],
    ['/health/liveness', { status: 'up' }],
  ] as const) {
    const response = await app.request(path);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), body);
  }
});

test('Readiness prüft PostgreSQL und meldet einen Ausfall mit 503', async () => {
  let reachable = true;
  const app = createApp({
    $client: {
      query: async () => {
        if (!reachable) {
          throw new Error('Datenbank nicht erreichbar');
        }
      },
    },
  } as unknown as typeof db);
  const ready = await app.request('/health/readiness');
  assert.equal(ready.status, 200);
  assert.deepEqual(await ready.json(), { status: 'up' });

  reachable = false;
  const unavailable = await app.request('/health/readiness');
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { status: 'down' });
  assert.equal((await app.request('/health/liveness')).status, 200);
});

test('GraphQL validiert IDs und Suchparameter vor dem DB-Zugriff', async () => {
  const graphql = createGraphqlApp({} as typeof db);
  const query = (value: string) =>
    graphql.request('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: value }),
    });
  const ready = await query('{ __typename }');
  assert.equal(ready.status, 200);
  assert.deepEqual(await ready.json(), { data: { __typename: 'Query' } });
  for (const value of [
    '{ veranstaltung(id: "1abc") { id } }',
    '{ veranstaltung(id: "0") { id } }',
    '{ veranstaltung(id: "2147483648") { id } }',
    '{ veranstaltungen(input: { limit: 101 }) { id } }',
    '{ veranstaltungen(input: { offset: -1 }) { id } }',
    '{ veranstaltungen(input: { ab: "morgen" }) { id } }',
  ]) {
    const response = await query(value);
    const result = await response.json();
    assert.equal(result.errors[0].extensions.code, 'BAD_USER_INPUT');
  }
});

test('RS256-Keycloak-Tokens verwenden zwischengespeicherte Signaturschlüssel', async () => {
  const issuer = 'https://issuer.example/realms/veranstaltung';
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const key = { ...(await exportJWK(publicKey)), kid: 'keycloak-test', alg: 'RS256' };
  let requests = 0;
  const verify = createAccessTokenVerifier(
    {
      issuer,
      audience: 'veranstaltungs-api',
      jwksUrl: issuer + '/protocol/openid-connect/certs',
      algorithms: ['RS256'],
      keycloakOrganizerRole: 'veranstalter',
    },
    async () => {
      requests += 1;
      return Response.json({ keys: [key] });
    },
  );
  const token = await new SignJWT({
    typ: 'Bearer',
    realm_access: { roles: ['veranstalter'] },
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'keycloak-test' })
    .setIssuer(issuer)
    .setAudience('veranstaltungs-api')
    .setSubject('owner')
    .setExpirationTime('1m')
    .sign(privateKey);

  assert.deepEqual(await verify('Bearer ' + token), { subject: 'owner' });
  assert.deepEqual(await verify('Bearer ' + token), { subject: 'owner' });
  assert.equal(requests, 1);
  const graphql = createGraphqlApp({} as typeof db, verify);
  const response = await graphql.request('/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify({ query: 'mutation { delete(id: "0") { success } }' }),
  });
  assert.equal((await response.json()).errors[0].extensions.code, 'BAD_USER_INPUT');
});

test('GraphQL schützt alle Mutationen vor dem DB-Zugriff', async () => {
  const database = {} as typeof db;
  const disabled = createGraphqlApp(database);
  const graphql = createGraphqlApp(database, async (authorization) => {
    if (authorization === 'Bearer reader') {
      throw new OrganizerRoleRequired();
    }
    if (authorization !== 'Bearer owner') {
      throw new Error('Ungültig');
    }
    return { subject: 'owner' };
  });
  const event = {
    titel: 'Test',
    datum: '2027-02-30T12:00:00Z',
    kategorie: 'KONZERT',
    preis: '12.50',
  };
  const place = { name: '', strasse: 'Weg 1', plz: '12345', stadt: 'Ort' };
  const ticket = { bezeichnung: 'Standard', preis: '12.50', kontingent: -1 };
  const request = async (
    target: typeof graphql,
    query: string,
    input: object,
    authorization?: string,
  ) => {
    const headers = new Headers({ 'Content-Type': 'application/json', Accept: 'application/json' });
    if (authorization) {
      headers.set('Authorization', authorization);
    }
    const response = await target.request('/graphql', {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, variables: { input } }),
    });
    return response.json();
  };
  for (const [query, input] of [
    ['mutation($input: VeranstaltungInput!) { create(input: $input) { id } }', event],
    [
      'mutation($input: VeranstaltungInput!) { update(id: "1", version: 0, input: $input) { id } }',
      event,
    ],
    ['mutation { delete(id: "0") { success } }', {}],
    [
      'mutation($input: OrtInput!) { updateOrt(veranstaltungId: "1", input: $input) { id } }',
      place,
    ],
    ['mutation { deleteOrt(veranstaltungId: "0") { success } }', {}],
    [
      'mutation($input: TicketInput!) { createTicket(veranstaltungId: "1", input: $input) { id } }',
      ticket,
    ],
    [
      'mutation($input: TicketInput!) { updateTicket(veranstaltungId: "1", id: "1", input: $input) { id } }',
      ticket,
    ],
    ['mutation { deleteTicket(veranstaltungId: "1", id: "0") { success } }', {}],
  ] as const) {
    assert.equal(
      (await request(disabled, query, input)).errors[0].extensions.code,
      'SERVICE_UNAVAILABLE',
    );
    for (const [authorization, code] of [
      [undefined, 'UNAUTHENTICATED'],
      ['Bearer invalid', 'UNAUTHENTICATED'],
      ['Bearer reader', 'FORBIDDEN'],
      ['Bearer owner', 'BAD_USER_INPUT'],
    ] as const) {
      assert.equal(
        (await request(graphql, query, input, authorization)).errors[0].extensions.code,
        code,
      );
    }
  }
});

test('Access-Tokens werden anhand der JWKS und Claims geprüft', async () => {
  const issuer = 'https://issuer.example';
  const audience = 'veranstaltungs-api';
  const generatePair = () =>
    crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const { privateKey, publicKey } = await generatePair();
  const wrongKey = await generatePair();
  const key = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'test', alg: 'ES256' };
  const verify = createAccessTokenVerifier(
    {
      issuer,
      audience,
      jwksUrl: issuer + '/jwks',
      algorithms: ['ES256'],
    },
    async () => Response.json({ keys: [key] }),
  );
  const sign = (claims: Record<string, unknown> = {}, signer = privateKey) =>
    new SignJWT({
      iss: issuer,
      aud: audience,
      sub: 'owner',
      exp: Math.floor(Date.now() / 1000) + 60,
      ...claims,
    })
      .setProtectedHeader({ kid: 'test', alg: 'ES256' })
      .sign(signer);

  assert.deepEqual(await verify('Bearer ' + (await sign())), { subject: 'owner' });
  await assert.rejects(verify(null));
  for (const claims of [
    { iss: 'https://other.example' },
    { aud: 'other' },
    { exp: 1 },
    { exp: undefined },
    { sub: undefined },
    { sub: ' ' },
    { iss: undefined },
    { aud: undefined },
    { nbf: Math.floor(Date.now() / 1000) + 120 },
  ]) {
    await assert.rejects(verify('Bearer ' + (await sign(claims))));
  }
  await assert.rejects(verify('Bearer ' + (await sign({}, wrongKey.privateKey))));
  const claims = {
    iss: issuer,
    aud: audience,
    sub: 'owner',
    exp: Math.floor(Date.now() / 1000) + 60,
  };
  const withoutKid = await new SignJWT(claims)
    .setProtectedHeader({ alg: 'ES256' })
    .sign(privateKey);
  await assert.rejects(verify('Bearer ' + withoutKid));
  const symmetricToken = await new SignJWT(claims)
    .setProtectedHeader({ kid: 'test', alg: 'HS256' })
    .sign(crypto.getRandomValues(new Uint8Array(32)));
  await assert.rejects(verify('Bearer ' + symmetricToken));

  const keycloakConfig = {
    issuer,
    audience,
    jwksUrl: issuer + '/jwks',
    algorithms: ['ES256'] as const,
    keycloakOrganizerRole: 'veranstalter',
  };
  const verifyKeycloak = createAccessTokenVerifier(keycloakConfig, async () =>
    Response.json({ keys: [key] }),
  );
  const roles = { realm_access: { roles: ['veranstalter'] } };
  assert.deepEqual(await verifyKeycloak('Bearer ' + (await sign({ typ: 'Bearer', ...roles }))), {
    subject: 'owner',
  });
  await assert.rejects(
    verifyKeycloak('Bearer ' + (await sign({ typ: 'Bearer' }))),
    OrganizerRoleRequired,
  );
  await assert.rejects(verifyKeycloak('Bearer ' + (await sign({ typ: 'ID', ...roles }))));

  const loopbackIssuer = 'http://127.0.0.1:8080/realms/veranstaltung';
  const loopbackConfig = {
    ...keycloakConfig,
    issuer: loopbackIssuer,
    jwksUrl: loopbackIssuer + '/certs',
  };
  assert.throws(() => createAccessTokenVerifier(loopbackConfig));
  assert.doesNotThrow(() =>
    createAccessTokenVerifier({ ...loopbackConfig, allowLoopbackHttp: true }),
  );
  assert.throws(() =>
    createAccessTokenVerifier({
      ...loopbackConfig,
      allowLoopbackHttp: true,
      jwksUrl: 'http://127.0.0.1:8081/certs',
    }),
  );
  assert.throws(() =>
    createAccessTokenVerifier({
      ...loopbackConfig,
      allowLoopbackHttp: true,
      issuer: 'http://example.org',
      jwksUrl: 'http://example.org/certs',
    }),
  );
});
