type EnvShape = {
  DATABASE_URL: string;
  STEAM_API_KEY: string;
  JWT_SECRET: string;
  PORT: number;
  RARE_THRESHOLD: number;
};

export function createEnv(values: EnvShape): EnvShape {
  if (!values.JWT_SECRET) {
    throw new Error("JWT_SECRET is required");
  }
  return values;
}
