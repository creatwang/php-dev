import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";
import { resolveLaravelLog } from "../dist/laravel-log.js";

const tempDirs: string[] = [];
const now = new Date("2026-12-29T10:35:00+08:00");

after(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("resolveLaravelLog", () => {
  test("uses today's daily file when it exists", async () => {
    const logsDir = await makeLogsDir();
    const daily = path.join(logsDir, "laravel-2026-12-29.log");
    await writeFile(path.join(logsDir, "laravel.log"), "old single\n", "utf8");
    await writeFile(daily, "today daily\n", "utf8");

    const target = await resolveLaravelLog(logsDir, now);
    assert.equal(target.file, daily);
    assert.equal(target.exists, true);
  });

  test("uses laravel.log when the project writes a single file", async () => {
    const logsDir = await makeLogsDir();
    const single = path.join(logsDir, "laravel.log");
    await writeFile(single, "single\n", "utf8");

    const target = await resolveLaravelLog(logsDir, now);
    assert.equal(target.file, single);
    assert.equal(target.exists, true);
  });

  test("watches today's daily file when older daily logs already exist", async () => {
    const logsDir = await makeLogsDir();
    await writeFile(path.join(logsDir, "laravel-2026-12-28.log"), "yesterday\n", "utf8");

    const target = await resolveLaravelLog(logsDir, now);
    assert.equal(target.file, path.join(logsDir, "laravel-2026-12-29.log"));
    assert.equal(target.exists, false);
  });

  test("falls back to laravel.log and reports missing when no log file exists", async () => {
    const logsDir = await makeLogsDir();

    const target = await resolveLaravelLog(logsDir, now);
    assert.equal(target.file, path.join(logsDir, "laravel.log"));
    assert.equal(target.exists, false);
  });

  test("prefers the newer file when both single and daily logs exist", async () => {
    const logsDir = await makeLogsDir();
    const single = path.join(logsDir, "laravel.log");
    const daily = path.join(logsDir, "laravel-2026-12-29.log");
    await writeFile(single, "single newer\n", "utf8");
    await writeFile(daily, "daily older\n", "utf8");
    await utimes(daily, new Date("2026-12-29T01:00:00+08:00"), new Date("2026-12-29T01:00:00+08:00"));
    await utimes(single, new Date("2026-12-29T10:00:00+08:00"), new Date("2026-12-29T10:00:00+08:00"));

    const target = await resolveLaravelLog(logsDir, now);
    assert.equal(target.file, single);
    assert.equal(target.exists, true);
  });
});

async function makeLogsDir(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "php-dev-logs-"));
  tempDirs.push(root);
  const logsDir = path.join(root, "storage", "logs");
  await mkdir(logsDir, { recursive: true });
  return logsDir;
}
