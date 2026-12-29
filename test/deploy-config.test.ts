import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { loadDeployFile, parseDeployYaml, resolveDeployGroup } from "../dist/deploy-config.js";

const yamlText = `
测试服:
  - url: http://10.0.0.1:8080
    user: admin
    token: token-a
    jobs:
      - pdms-back
      - pdms-front
  - url: http://10.0.0.2:8080
    user: admin
    token: token-b
    jobs:
      - pdms-admin
预发:
  - url: http://10.0.0.3:8080
    user: admin
    token: token-c
    jobs:
      - pdms-back
`;

describe("parseDeployYaml", () => {
  test("reads groups, servers and jobs", () => {
    const file = parseDeployYaml(yamlText);
    assert.deepEqual(Object.keys(file), ["测试服", "预发"]);
    assert.equal(file["测试服"]?.[0]?.url, "http://10.0.0.1:8080");
    assert.deepEqual(file["测试服"]?.[0]?.jobs, ["pdms-back", "pdms-front"]);
    assert.equal(file["测试服"]?.[1]?.jobs[0], "pdms-admin");
  });

  test("reports a missing token", () => {
    assert.throws(
      () =>
        parseDeployYaml(`
测试服:
  - url: http://10.0.0.1:8080
    user: admin
    jobs:
      - pdms-back
`),
      /Token/,
    );
  });
});

describe("resolveDeployGroup", () => {
  test("returns the named group", () => {
    const file = parseDeployYaml(yamlText);
    const result = resolveDeployGroup(file, "测试服");
    assert.equal(result.kind, "group");
    if (result.kind === "group") assert.equal(result.servers.length, 2);
  });

  test("asks when no group name is given", () => {
    const file = parseDeployYaml(yamlText);
    const result = resolveDeployGroup(file);
    assert.equal(result.kind, "prompt");
    if (result.kind === "prompt") assert.deepEqual(result.names, ["测试服", "预发"]);
  });

  test("lists existing groups when the name is missing", () => {
    const file = parseDeployYaml(yamlText);
    const result = resolveDeployGroup(file, "生产");
    assert.equal(result.kind, "missing");
    if (result.kind === "missing") {
      assert.match(result.message, /测试服/);
      assert.match(result.message, /预发/);
    }
  });
});

describe("loadDeployFile", () => {
  test("asks to create pdev-deploy.yml when the file is missing", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "pdev-deploy-"));
    await assert.rejects(() => loadDeployFile(dir), /先在当前目录创建 pdev-deploy.yml/);
  });

  test("loads pdev-deploy.yml from the given directory", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "pdev-deploy-"));
    await writeFile(path.join(dir, "pdev-deploy.yml"), yamlText, "utf8");
    const file = await loadDeployFile(dir);
    assert.equal(file["预发"]?.[0]?.user, "admin");
  });
});
