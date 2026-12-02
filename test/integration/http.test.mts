import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'vitest';
import realm from '../../extras/compose/keycloak/veranstaltung-realm.json' with { type: 'json' };

const api = new URL(`http://127.0.0.1:${process.env['PORT'] ?? '3000'}`);
const issuer = process.env['OIDC_ISSUER'] ?? 'http://127.0.0.1:8080/realms/veranstaltung';

const request = (url: string | URL, init?: RequestInit) =>
  fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(10_000) });

async function login(username: string) {
  const account = realm.users.find((user) => user.username === username);
  const password = account?.credentials.find((entry) => entry.type === 'password')?.value;
  assert.ok(password, `Testpasswort für ${username} fehlt im Realm-Import`);
  const response = await request(`${issuer}/protocol/openid-connect/token`, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: 'veranstaltungs-cli',
      grant_type: 'password',
      username,
      password,
    }),
  });
  assert.equal(response.status, 200, `Keycloak-Anmeldung für ${username}`);
  const { access_token: token } = (await response.json()) as { access_token?: string };
  assert.ok(token, `Access Token für ${username} fehlt`);
  return `Bearer ${token}`;
}

test(
  'Nur der Eigentümer kann eine Veranstaltung über REST oder GraphQL ändern oder löschen',
  {
    timeout: 45_000,
  },
  async () => {
    const [owner, other] = await Promise.all([login('veranstalter-a'), login('veranstalter-b')]);
    const input = {
      titel: `HTTP-Test ${randomUUID()}`,
      datum: new Date(Date.now() + 86_400_000).toISOString(),
      kategorie: 'KONZERT',
      preis: '12.50',
    };
    const created = await request(new URL('/veranstaltungen', api), {
      method: 'POST',
      headers: { Authorization: owner, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    assert.equal(created.status, 201);
    const location = created.headers.get('Location');
    assert.ok(location, 'Location der angelegten Veranstaltung fehlt');
    const eventUrl = new URL(location, api);
    const id = /^\/veranstaltungen\/(\d+)$/.exec(eventUrl.pathname)?.[1];
    assert.ok(id && eventUrl.origin === api.origin, 'Unerwartete Veranstaltungs-URL');

    try {
      const etag = created.headers.get('ETag');
      assert.ok(etag, 'ETag der angelegten Veranstaltung fehlt');
      const foreignUpdate = await request(eventUrl, {
        method: 'PUT',
        headers: {
          Authorization: other,
          'Content-Type': 'application/json',
          'If-Match': etag,
        },
        body: JSON.stringify({ ...input, titel: 'Fremder Änderungsversuch' }),
      });
      assert.equal(foreignUpdate.status, 404, 'Veranstalter B darf REST-PUT nicht ausführen');

      const foreignDelete = await request(eventUrl, {
        method: 'DELETE',
        headers: { Authorization: other },
      });
      assert.equal(foreignDelete.status, 404, 'Veranstalter B darf REST-DELETE nicht ausführen');

      const graphQL = await request(new URL('/graphql', api), {
        method: 'POST',
        headers: { Authorization: other, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: 'mutation ($id: ID!) { delete(id: $id) { success } }',
          variables: { id },
        }),
      });
      assert.equal(graphQL.status, 200);
      const result = (await graphQL.json()) as { errors?: { extensions?: { code?: string } }[] };
      assert.equal(result.errors?.[0]?.extensions?.code, 'BAD_USER_INPUT');

      const unchanged = await request(eventUrl);
      assert.equal(unchanged.status, 200);
      assert.equal(unchanged.headers.get('ETag'), etag);
      assert.equal(((await unchanged.json()) as { titel: string }).titel, input.titel);
    } finally {
      const removed = await request(eventUrl, {
        method: 'DELETE',
        headers: { Authorization: owner },
      });
      assert.equal(removed.status, 204, 'Veranstalter A räumt seine Testveranstaltung auf');
    }
  },
);

test('Nur der Eigentümer kann ein gültiges Veranstaltungsbild hochladen', async () => {
  const [owner, other] = await Promise.all([login('veranstalter-a'), login('veranstalter-b')]);
  const created = await request(new URL('/veranstaltungen', api), {
    method: 'POST',
    headers: { Authorization: owner, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      titel: `Bild-Test ${randomUUID()}`,
      datum: new Date(Date.now() + 86_400_000).toISOString(),
      kategorie: 'KONZERT',
      preis: '0.00',
    }),
  });
  assert.equal(created.status, 201);
  const eventUrl = created.headers.get('Location');
  assert.ok(eventUrl);
  const imageUrl = new URL(`${eventUrl}/bild`, api);
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0fgAAAAASUVORK5CYII=',
    'base64',
  );

  const upload = (authorization: string, file: Blob) => {
    const body = new FormData();
    body.set('file', file, 'bild');
    return request(imageUrl, { method: 'PUT', headers: { Authorization: authorization }, body });
  };
  const image = new Blob([png], { type: 'image/png' });

  try {
    assert.equal((await request(imageUrl)).status, 404);
    assert.equal((await upload(owner, new Blob(['text'], { type: 'text/plain' }))).status, 415);
    assert.equal((await upload(owner, new Blob(['text'], { type: 'image/png' }))).status, 415);
    assert.equal(
      (await upload(owner, new Blob([new Uint8Array(512 * 1024 + 1)], { type: 'image/png' })))
        .status,
      413,
    );
    assert.equal((await upload(owner, image)).status, 204);
    assert.equal((await upload(other, image)).status, 404);
    const downloaded = await request(imageUrl);
    assert.equal(downloaded.status, 200);
    assert.equal(downloaded.headers.get('Content-Type'), 'image/png');
    assert.match(downloaded.headers.get('Content-Disposition') ?? '', /^attachment;/);
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), png);
  } finally {
    const removed = await request(eventUrl, {
      method: 'DELETE',
      headers: { Authorization: owner },
    });
    assert.equal(removed.status, 204);
  }
  assert.equal((await request(imageUrl)).status, 404);
});
