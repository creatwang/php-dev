import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";
import { resolveStartProject } from "../dist/start-project.js";
import { readLogTail, waitUntilPortsListen } from "../dist/ready.js";

const tempDirs: string[] = [];
const projects = [
  { name: "pdms-old", publicDir: "D:\\phpStormProject\\storev2_back\\public" },
  { name: "pdms", publicDir: "D:\\phpStormProject\\pdms3_back\\public" },
];

after(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("resolveStartProject", () => {
  test("starts the named project", () => {
    const result = resolveStartProject(projects, "pdms");
    assert.equal(result.kind, "project");
    if (result.kind === "project") assert.equal(result.project.name, "pdms");
  });

  test("starts the last project when no name is given", () => {
    const result = resolveStartProject(projects, undefined, "pdms-old");
    assert.equal(result.kind, "project");
    if (result.kind === "project") assert.equal(result.project.name, "pdms-old");
  });

  test("asks when there is no name and no last project", () => {
    const result = resolveStartProject(projects);
    assert.equal(result.kind, "prompt");
  });

  test("starts the only project without asking", () => {
    const result = resolveStartProject([projects[1]]);
    assert.equal(result.kind, "project");
    if (result.kind === "project") assert.equal(result.project.name, "pdms");
  });

  test("reports a missing project name", () => {
    const result = resolveStartProject(projects, "missing");
    assert.equal(result.kind, "missing");
    if (result.kind === "missing") assert.equal(result.name, "missing");
  });
});

describe("waitUntilPortsListen", () => {
  test("returns after the required ports are listening", async () => {
    let calls = 0;
    await waitUntilPortsListen([80, 4523], async () => {
      calls += 1;
      return calls >= 2 ? [80, 4523] : [80];
    }, 1000, 10);
    assert.equal(calls >= 2, true);
  });

  test("throws when ports stay closed", async () => {
    await assert.rejects(
      () => waitUntilPortsListen([80, 4523], async () => [80], 40, 10),
      /4523/,
    );
  });
});

describe("readLogTail", () => {
  test("returns the last lines of the nginx error log", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "php-dev-ready-"));
    tempDirs.push(dir);
    const file = path.join(dir, "error.log");
    await writeFile(file, ["one", "two", "three", "four"].join("\n"), "utf8");

    const tail = await readLogTail(file, 2);
    assert.equal(tail, "three\nfour");
  });

  test("returns empty text when the log file is missing", async () => {
    const tail = await readLogTail(path.join(os.tmpdir(), "php-dev-missing-error.log"), 20);
    assert.equal(tail, "");
  });
});
