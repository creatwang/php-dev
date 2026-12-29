import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { removeProjects } from "../dist/remove-project.js";
import type { AppConfig } from "../dist/config.js";

const config: AppConfig = {
  nginxDir: "C:\\Users\\M\\.php-dev\\nginx\\nginx-1.30.9",
  phpCgi: "C:\\php\\php-cgi.exe",
  host: "yn.test",
  projects: [
    { name: "pdms-old", publicDir: "D:\\phpStormProject\\storev2_back\\public" },
    { name: "pdms", publicDir: "D:\\phpStormProject\\pdms3_back\\public" },
    { name: "demo", publicDir: "D:\\phpStormProject\\demo\\public" },
  ],
  queuePicks: {
    "d:/phpstormproject/storev2_back/public": ["default"],
    "d:/phpstormproject/pdms3_back/public": ["default"],
  },
  lastProject: "pdms",
};

describe("removeProjects", () => {
  test("removes the selected projects and keeps the rest", () => {
    const result = removeProjects(config, ["pdms-old", "demo"]);
    assert.equal(result.kind, "ok");
    if (result.kind !== "ok") return;
    assert.deepEqual(result.config.projects.map((item) => item.name), ["pdms"]);
    assert.equal(result.config.lastProject, "pdms");
    assert.equal(result.config.queuePicks?.["d:/phpstormproject/storev2_back/public"], undefined);
    assert.deepEqual(result.removed.map((item) => item.name), ["pdms-old", "demo"]);
  });

  test("clears lastProject when the current project is removed", () => {
    const result = removeProjects(config, ["pdms"]);
    assert.equal(result.kind, "ok");
    if (result.kind !== "ok") return;
    assert.equal(result.config.lastProject, undefined);
    assert.deepEqual(result.config.projects.map((item) => item.name), ["pdms-old", "demo"]);
  });

  test("refuses to remove every project", () => {
    const result = removeProjects(config, ["pdms-old", "pdms", "demo"]);
    assert.equal(result.kind, "invalid");
    if (result.kind === "invalid") assert.match(result.message, /至少保留一个项目/);
  });

  test("refuses an empty selection", () => {
    const result = removeProjects(config, []);
    assert.equal(result.kind, "invalid");
  });
});
