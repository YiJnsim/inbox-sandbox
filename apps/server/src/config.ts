import path from "node:path";

function readSecret(name: string): string {
  const value = process.env[name];
  if (value && value.length > 0) return value;
  if (process.env.NODE_ENV === "production") {
    throw new Error(`缺少必需的环境变量：${name}`);
  }
  return "dev-only-insecure-secret";
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  nodeEnv: process.env.NODE_ENV ?? "development",
  jwtSecret: readSecret("JWT_SECRET"),
  /** 没有 HTTPS 时必须是 false，否则浏览器会丢弃登录 Cookie */
  cookieSecure: process.env.COOKIE_SECURE === "true",
  publicDir: process.env.PUBLIC_DIR ?? path.resolve(__dirname, "../../web/dist")
};
