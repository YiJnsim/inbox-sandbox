import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // 集成测试共用同一个 PostgreSQL：串行执行，避免并发建版本时的唯一键竞争
    fileParallelism: false
  }
});
