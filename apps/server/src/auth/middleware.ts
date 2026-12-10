import type { NextFunction, Request, Response } from "express";

import { prisma } from "../db";
import { AUTH_COOKIE, readCookie } from "./cookies";
import { verifyAuthToken } from "./token";

export interface AuthedUser {
  id: string;
  role: string;
}

export async function requireUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = readCookie(req, AUTH_COOKIE);
    const payload = token ? verifyAuthToken(token) : null;
    if (!payload) {
      res.status(401).json({ error: { code: "UNAUTHORIZED", message: "请先登录" } });
      return;
    }

    const user = await prisma.appUser.findUnique({ where: { id: payload.sub } });
    if (!user) {
      res.status(401).json({ error: { code: "UNAUTHORIZED", message: "请先登录" } });
      return;
    }

    res.locals.user = { id: user.id, role: user.role } satisfies AuthedUser;
    next();
  } catch (error) {
    next(error);
  }
}
