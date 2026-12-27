type EnvShape = {
  DATABASE_URL: string;
  STEAM_API_KEY: string;
  TMDB_API_KEY: string;
  JWT_SECRET: string;
  PORT: number;
  RARE_THRESHOLD: number;
  UPLOAD_DIR: string;
  MAX_UPLOAD_BYTES: number;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
  R2_ACCOUNT_ID: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  R2_BUCKET: string;
  /** Extra web origins allowed to call the API from a browser, comma separated. */
  CORS_ORIGINS: string;
  /** "true" serves Swagger UI at /swagger even in production. */
  ENABLE_SWAGGER: string;
  /** Lets GitHub Actions publish Android builds; at least 32 characters, or publishing is off. */
  APP_RELEASE_TOKEN: string;
  /** Shared with the `/api` proxy of ctk-apps-web, which then says who calls; at least 32 characters, or it is off. */
  WEB_PROXY_KEY: string;
};

/** A production container: NODE_ENV=production (set in the Dockerfile), or running on Fly. */
export function isProductionEnv(): boolean {
  return process.env.NODE_ENV === "production" || Boolean(process.env.FLY_APP_NAME);
}

/** The fallback in env.ts for local development; anyone can read it in the source. */
export const DEV_JWT_SECRET = "dev-secret-change-me";

const MIN_JWT_SECRET_LENGTH = 32;

type EnvOptions = {
  /** Defaults to a production container (NODE_ENV=production, or running on Fly). */
  production?: boolean;
  warn?: (message: string) => void;
};

export function createEnv(values: EnvShape, options: EnvOptions = {}): EnvShape {
  const production = options.production ?? isProductionEnv();
  const warn = options.warn ?? ((message: string) => console.warn(message));

  if (!values.JWT_SECRET) {
    throw new Error("JWT_SECRET is required");
  }
  if (production) {
    // The default is public, so a deployment that forgot the secret would accept forged
    // tokens for any user, admins included. Refuse to start instead.
    if (values.JWT_SECRET === DEV_JWT_SECRET) {
      throw new Error("JWT_SECRET must be set to a private value in production (it is still the built-in development default)");
    }
    if (values.JWT_SECRET.length < MIN_JWT_SECRET_LENGTH) {
      warn(
        `[security] JWT_SECRET is ${values.JWT_SECRET.length} characters; use at least ${MIN_JWT_SECRET_LENGTH} (for example \`openssl rand -hex 32\`). Changing it signs everyone out.`,
      );
    }
  }
  return values;
}
