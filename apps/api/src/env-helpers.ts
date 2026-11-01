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
};

export function createEnv(values: EnvShape): EnvShape {
  if (!values.JWT_SECRET) {
    throw new Error("JWT_SECRET is required");
  }
  return values;
}
