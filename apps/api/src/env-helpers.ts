type EnvShape = {
  DATABASE_URL: string;
  STEAM_API_KEY: string;
  JWT_SECRET: string;
  FRONTEND_URL: string;
  API_PUBLIC_URL: string;
  AUTH_SUCCESS_MODE: "page" | "redirect";
  PORT: number;
  RARE_THRESHOLD: number;
};

export function createEnv(values: EnvShape): EnvShape {
  if (!values.JWT_SECRET) {
    throw new Error("JWT_SECRET is required");
  }
  if (values.AUTH_SUCCESS_MODE !== "page" && values.AUTH_SUCCESS_MODE !== "redirect") {
    throw new Error('AUTH_SUCCESS_MODE must be "page" or "redirect"');
  }
  return values;
}
