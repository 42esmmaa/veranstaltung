import { z } from 'zod';
import { getConfig } from '../config/config.mts';

export interface TokenData {
  readonly username: string;
  readonly password: string;
}

const TokenSchema = z.object({ access_token: z.string().min(1) }).passthrough();

/** Wie in der Vorlage Zugangsdaten an den konfigurierten Keycloak weiterreichen. */
export async function token(data: TokenData, request: typeof fetch = fetch) {
  const { keycloak } = await getConfig();
  if (!keycloak.issuer) {
    return undefined;
  }
  try {
    const issuer = new URL(keycloak.issuer);
    const allowed =
      issuer.protocol === 'https:' ||
      (keycloak.allowLoopbackHttp &&
        issuer.protocol === 'http:' &&
        issuer.hostname === '127.0.0.1');
    if (!allowed || issuer.username || issuer.password || issuer.search || issuer.hash) {
      return undefined;
    }
    const response = await request(
      `${issuer.href.replace(/\/$/u, '')}/protocol/openid-connect/token`,
      {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          username: data.username,
          password: data.password,
          grant_type: 'password',
          client_id: keycloak.clientId,
          ...(keycloak.clientSecret ? { client_secret: keycloak.clientSecret } : {}),
        }),
      },
    );
    if (response.status !== 200) {
      return undefined;
    }
    const result = TokenSchema.safeParse(await response.json());
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}
