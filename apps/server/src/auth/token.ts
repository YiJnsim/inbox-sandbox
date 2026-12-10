import jwt from "jsonwebtoken";

import { config } from "../config";

export interface AuthTokenPayload {
  sub: string;
  tenantId: string | null;
  role: string;
}

const TOKEN_TTL = "7d";

export function signAuthToken(payload: AuthTokenPayload): string {
  return jwt.sign({ tenantId: payload.tenantId, role: payload.role }, config.jwtSecret, {
    subject: payload.sub,
    expiresIn: TOKEN_TTL
  });
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    if (typeof decoded === "string" || !decoded || typeof decoded.sub !== "string") return null;
    return {
      sub: decoded.sub,
      tenantId: typeof decoded.tenantId === "string" ? decoded.tenantId : null,
      role: typeof decoded.role === "string" ? decoded.role : "author"
    };
  } catch {
    return null;
  }
}
