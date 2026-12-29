import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";
import { spawnSync } from "node:child_process";
import { readLocalNginxDir } from "../dist/nginx-dir.js";

const tempDirs: string[] = [];

after(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("readLocalNginxDir", () => {
  test("accepts a directory that contains nginx.exe and nginx.conf", async () => {
    const nginxDir = await makeNginxDir();
    const result = readLocalNginxDir(nginxDir);
    assert.equal(result.kind, "ok");
    if (result.kind === "ok") assert.equal(result.nginxDir, path.resolve(nginxDir));
  });

  test("rejects a directory without nginx.exe", async () => {
    const nginxDir = await mkdtemp(path.join(os.tmpdir(), "php-dev-empty-"));
    tempDirs.push(nginxDir);
    const result = readLocalNginxDir(nginxDir);
    assert.equal(result.kind, "invalid");
  });
});

describe("cli help", () => {
  test("lists init and does not list create", () => {
    const result = spawnSync(process.execPath, ["dist/cli.js", "--help"], {
      cwd: path.resolve("."),
      encoding: "utf8",
    });
    assert.equal(result.status, 0);
    assert.match(result.stdout, /\binit\b/);
    assert.equal(/\bcreate\b/.test(result.stdout), false);
  });
});

async function makeNginxDir(): Promise<string> {
  const nginxDir = await mkdtemp(path.join(os.tmpdir(), "php-dev-local-nginx-"));
  tempDirs.push(nginxDir);
  await mkdir(path.join(nginxDir, "conf"), { recursive: true });
  await writeFile(path.join(nginxDir, "nginx.exe"), "", "utf8");
  await writeFile(path.join(nginxDir, "conf", "nginx.conf"), "http {}\n", "utf8");
  return nginxDir;
}
