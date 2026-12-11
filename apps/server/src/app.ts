import express, { type Express, type NextFunction, type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";

import { authRouter } from "./auth/router";
import { config } from "./config";
import { modulesRouter } from "./modules/router";
import { runsRouter } from "./runs/router";
import { StateInvalidError } from "./runs/state-schema";

/** 本地开发：apps/server/dist/../../web/dist → apps/web/dist */
const DEFAULT_PUBLIC_DIR = path.resolve(__dirname, "../../web/dist");

export interface AppOptions {
  /** 前端构建产物目录；默认 PUBLIC_DIR 环境变量或 apps/web/dist */
  publicDir?: string;
}

export function createApp(options: AppOptions = {}): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ ok: true });
  });

  app.use("/api/auth", authRouter());
  app.use("/api/runs", runsRouter());
  app.use("/api/modules", modulesRouter());

  // /api 下未命中的路径必须 404，不能被前端页面兜底吞掉
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "接口不存在" } });
  });

  const publicDir = options.publicDir ?? config.publicDir;
  const indexHtml = path.join(publicDir, "index.html");

  if (fs.existsSync(indexHtml)) {
    app.use(express.static(publicDir, { index: false }));
    // 前端路由（/login、/dashboard...）统一回落到 index.html
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api")) {
        next();
        return;
      }
      res.sendFile(indexHtml);
    });
  } else {
    // 还没构建前端时的兜底页，保证 / 永远可访问
    app.get("/", (_req, res) => {
      res
        .type("html")
        .send('<!doctype html><html lang="zh-CN"><meta charset="utf-8" /><title>Hello</title><h1>Hello</h1>');
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof StateInvalidError) {
      console.error("[server] state contract violation:", err.detail);
      res.status(500).json({ error: { code: "STATE_INVALID", message: "对局状态不符合契约，已停止返回" } });
      return;
    }
    console.error("[server] unhandled error", err);
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "服务器开小差了，请稍后再试" } });
  });

  return app;
}