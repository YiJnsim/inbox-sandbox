import { Prisma } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";

import { prisma } from "../db";
import { AUTH_COOKIE, clearAuthCookie, readCookie, setAuthCookie } from "./cookies";
import { hashPassword, verifyPassword } from "./password";
import { loginSchema, registerSchema } from "./schemas";
import { signAuthToken, verifyAuthToken } from "./token";

interface UserRow {
  id: string;
  email: string;
  name: string | null;
  role: string;
  tenantId: string | null;
  createdAt: Date;
  tenant?: { name: string } | null;
}

function toPublicUser(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    tenantId: user.tenantId,
    organizationName: user.tenant?.name ?? "未命名组织",
    createdAt: user.createdAt
  };
}

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

function asyncHandler(handler: Handler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res, next).catch(next);
  };
}

function unauthorized(res: Response): void {
  res.status(401).json({ error: { code: "UNAUTHORIZED", message: "请先登录" } });
}

export function authRouter(): Router {
  const router = Router();

  router.post(
    "/register",
    asyncHandler(async (req, res) => {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: { code: "INVALID_INPUT", message: "请检查姓名、邮箱和密码（密码 8–72 位）" }
        });
        return;
      }

      const { name, email, password } = parsed.data;
      const existing = await prisma.appUser.findUnique({ where: { email } });
      if (existing) {
        res.status(409).json({ error: { code: "EMAIL_TAKEN", message: "该邮箱已注册" } });
        return;
      }

      const passwordHash = await hashPassword(password);

      try {
        const user = await prisma.appUser.create({
          data: {
            name,
            email,
            passwordHash,
            tenant: { create: { name: "默认组织" } }
          },
          include: { tenant: { select: { name: true } } }
        });

        setAuthCookie(res, signAuthToken({ sub: user.id, tenantId: user.tenantId, role: user.role }));
        res.status(201).json({ user: toPublicUser(user) });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          res.status(409).json({ error: { code: "EMAIL_TAKEN", message: "该邮箱已注册" } });
          return;
        }
        throw error;
      }
    })
  );

  router.post(
    "/login",
    asyncHandler(async (req, res) => {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: { code: "INVALID_INPUT", message: "请填写正确的邮箱和密码" } });
        return;
      }

      const { email, password } = parsed.data;
      const user = await prisma.appUser.findUnique({
        where: { email },
        include: { tenant: { select: { name: true } } }
      });
      const valid = user ? await verifyPassword(password, user.passwordHash) : false;

      if (!user || !valid) {
        res.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "邮箱或密码错误" } });
        return;
      }

      setAuthCookie(res, signAuthToken({ sub: user.id, tenantId: user.tenantId, role: user.role }));
      res.status(200).json({ user: toPublicUser(user) });
    })
  );

  router.post("/logout", (_req, res) => {
    clearAuthCookie(res);
    res.status(200).json({ ok: true });
  });

  router.get(
    "/me",
    asyncHandler(async (req, res) => {
      const token = readCookie(req, AUTH_COOKIE);
      if (!token) {
        unauthorized(res);
        return;
      }

      const payload = verifyAuthToken(token);
      if (!payload) {
        unauthorized(res);
        return;
      }

      try {
        const user = await prisma.appUser.findUnique({
          where: { id: payload.sub },
          include: { tenant: { select: { name: true } } }
        });
        if (!user) {
          unauthorized(res);
          return;
        }
        res.status(200).json({ user: toPublicUser(user) });
      } catch {
        unauthorized(res);
      }
    })
  );

  return router;
}