import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";
import { isManagedNginxDir } from "../dist/config.js";
import { detachSite, removeSiteInclude, restoreLocalhost } from "../dist/nginx.js";

const tempDirs: string[] = [];

after(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("isManagedNginxDir", () => {
  test("treats nginx downloaded under .php-dev as owned by the tool", () => {
    const home = path.join("C:\\Users\\M", ".php-dev");
    const nginxDir = path.join(home, "nginx", "nginx-1.30.9");
    assert.equal(isManagedNginxDir(nginxDir, [home]), true);
  });

  test("treats a user nginx directory as not owned by the tool", () => {
    const home = path.join("C:\\Users\\M", ".php-dev");
    assert.equal(isManagedNginxDir("D:\\env\\nginx-1.30.9\\nginx-1.30.9", [home]), false);
  });
});

describe("nginx site cleanup", () => {
  test("removes php-dev include lines and restores localhost", () => {
    const conf = [
      "http {",
      "    server {",
      "        listen       80;",
      "        server_name  nginx-welcome;",
      "    }",
      "    include php-dev.conf;",
      "    include yn-php-dev.conf;",
      "}",
      "",
    ].join("\n");

    const next = restoreLocalhost(removeSiteInclude(conf));
    assert.equal(next.includes("include php-dev.conf;"), false);
    assert.equal(next.includes("include yn-php-dev.conf;"), false);
    assert.match(next, /server_name\s+localhost;/);
    assert.equal(next.includes("nginx-welcome"), false);
  });

  test("detachSite deletes the site file and rewrites nginx.conf", async () => {
    const nginxDir = await mkdtemp(path.join(os.tmpdir(), "php-dev-nginx-"));
    tempDirs.push(nginxDir);
    const confDir = path.join(nginxDir, "conf");
    await mkdir(confDir, { recursive: true });
    await writeFile(
      path.join(confDir, "nginx.conf"),
      [
        "http {",
        "    server {",
        "        listen       80;",
        "        server_name  nginx-welcome;",
        "    }",
        "    include php-dev.conf;",
        "}",
        "",
      ].join("\n"),
      "utf8",
    );
    await writeFile(path.join(confDir, "php-dev.conf"), "server {}\n", "utf8");
    await writeFile(path.join(confDir, "php-dev.conf.bak"), "server {}\n", "utf8");

    await detachSite(nginxDir);

    const main = await readFile(path.join(confDir, "nginx.conf"), "utf8");
    assert.equal(main.includes("include php-dev.conf;"), false);
    assert.match(main, /server_name\s+localhost;/);
    await assert.rejects(() => readFile(path.join(confDir, "php-dev.conf"), "utf8"));
    await assert.rejects(() => readFile(path.join(confDir, "php-dev.conf.bak"), "utf8"));
  });
});
