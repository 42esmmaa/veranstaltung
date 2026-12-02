import { loadConfig } from 'c12';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

export const configURL = new URL(import.meta.url);
const tomlURL = new URL('config.toml', configURL);
const LogLevelSchema = z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']);

export const ConfigSchema = z.object({
  server: z.object({
    port: z.number().int().min(1).max(65_535).default(3000),
    metricsEnabled: z.boolean().default(false),
  }),
  db: z.object({
    url: z.string().default(''),
  }),
  keycloak: z
    .object({
      issuer: z.string().default(''),
      audience: z.string().default(''),
      jwksUrl: z.string().default(''),
      clientId: z.string().min(1).default('veranstaltungs-cli'),
      clientSecret: z.string().default(''),
      allowLoopbackHttp: z.boolean().default(false),
    })
    .refine(
      ({ issuer, audience, jwksUrl }) =>
        [issuer, audience, jwksUrl].every(Boolean) || ![issuer, audience, jwksUrl].some(Boolean),
      'OIDC_ISSUER, OIDC_AUDIENCE und OIDC_JWKS_URL gemeinsam setzen.',
    ),
  log: z.object({
    level: LogLevelSchema.default('info'),
  }),
});

export type Config = z.infer<typeof ConfigSchema>;

function booleanFromEnv(name: string) {
  const value = process.env[name];
  if (value === undefined) {
    return undefined;
  }
  if (value !== 'true' && value !== 'false') {
    throw new Error(`${name} muss true oder false sein.`);
  }
  return value === 'true';
}

/** TOML wie in der Vorlage laden; bestehende Umgebungsvariablen haben Vorrang. */
export async function getConfig(): Promise<Config> {
  const { config } = await loadConfig({
    name: 'config',
    configFile: fileURLToPath(tomlURL),
    configFileRequired: true,
    dotenv: true,
    schema: ConfigSchema,
    overrides: () => ({
      server: {
        port: process.env['PORT'] === undefined ? undefined : Number(process.env['PORT']),
        metricsEnabled: booleanFromEnv('METRICS_ENABLED'),
      },
      db: { url: process.env['DATABASE_URL'] },
      keycloak: {
        issuer: process.env['OIDC_ISSUER'],
        audience: process.env['OIDC_AUDIENCE'],
        jwksUrl: process.env['OIDC_JWKS_URL'],
        clientId: process.env['OIDC_CLIENT_ID'],
        clientSecret: process.env['OIDC_CLIENT_SECRET'],
        allowLoopbackHttp: booleanFromEnv('OIDC_ALLOW_LOOPBACK_HTTP'),
      },
      log: {
        level:
          process.env['LOG_LEVEL'] === undefined
            ? undefined
            : LogLevelSchema.parse(process.env['LOG_LEVEL']),
      },
    }),
  });
  return ConfigSchema.parse(config);
}
