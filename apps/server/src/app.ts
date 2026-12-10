import express, { type Express } from "express";
import fs from "node:fs";
import path from "node:path";

/** 本地开发：apps/server/dist/../../web/dist → apps/web/dist */
const DEFAULT_PUBLIC_DIR = path.resolve(__dirname, "../../web/dist");

export interface AppOptions {
  /** 前端构建产物目录；默认 publicDir 环境变量或 apps/web/dist */
  publicDir?: string;
}

export function createApp(options: AppOptions = {}): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.status(200).json({ ok: true });
  });

  // /api 下未命中的路径必须 404，不能被前端页面兜底吞掉
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "接口不存在" } });
  });

  const publicDir = options.publicDir ?? process.env.PUBLIC_DIR ?? DEFAULT_PUBLIC_DIR;
  const indexHtml = path.join(publicDir, "index.html");

  if (fs.existsSync(indexHtml)) {
    app.use(express.static(publicDir, { index: false }));
    app.get("/", (_req, res) => {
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

  return app;
}
