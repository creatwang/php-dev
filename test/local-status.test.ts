import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { hostsHas, missingHostsHint } from "../dist/hosts.js";
import { formatProjectList } from "../dist/project-list.js";
import { formatStatus } from "../dist/status-report.js";
import { doctorChecks } from "../dist/doctor.js";
import type { AppConfig } from "../dist/config.js";

const config: AppConfig = {
  nginxDir: "C:\\Users\\M\\.php-dev\\nginx\\nginx-1.30.9",
  phpCgi: "C:\\php\\php-cgi.exe",
  host: "yn.test",
  projects: [
    { name: "pdms-old", publicDir: "D:\\phpStormProject\\storev2_back\\public" },
    { name: "pdms", publicDir: "D:\\phpStormProject\\pdms3_back\\public" },
  ],
  lastProject: "pdms",
  fastcgiPort: 4523,
};

describe("hostsHas", () => {
  test("finds the domain on a 127.0.0.1 line", () => {
    assert.equal(hostsHas("yn.test", "127.0.0.1 yn.test\n"), true);
  });

  test("ignores comments and other hosts", () => {
    assert.equal(hostsHas("yn.test", "# 127.0.0.1 yn.test\n127.0.0.1 other.test\n"), false);
  });
});

describe("missingHostsHint", () => {
  test("returns the hosts line when the domain is missing", () => {
    assert.equal(missingHostsHint("yn.test", "127.0.0.1 localhost\n"), "hosts 需要有这一行：127.0.0.1 yn.test");
  });

  test("returns nothing when the domain is already present or unused", () => {
    assert.equal(missingHostsHint("yn.test", "127.0.0.1 yn.test\n"), undefined);
    assert.equal(missingHostsHint("", "127.0.0.1 localhost\n"), undefined);
  });
});

describe("formatProjectList", () => {
  test("marks the last project and prints the current site", () => {
    const lines = formatProjectList(config, "D:/phpStormProject/pdms3_back/public");
    assert.equal(lines.some((line) => line.includes("pdms") && line.includes("上次启动")), true);
    assert.equal(lines.some((line) => line.includes("当前站点") && line.includes("pdms")), true);
  });
});

describe("formatStatus", () => {
  test("prints project, domain, ports and process state", () => {
    const lines = formatStatus({
      project: "pdms",
      host: "yn.test",
      httpPort: 80,
      fastcgiPort: 4523,
      nginxRunning: true,
      phpRunning: false,
    });
    assert.equal(lines.some((line) => line.includes("pdms")), true);
    assert.equal(lines.some((line) => line.includes("yn.test")), true);
    assert.equal(lines.some((line) => line.includes("4523")), true);
    assert.equal(lines.some((line) => /Nginx/.test(line) && /运行/.test(line)), true);
    assert.equal(lines.some((line) => /php-cgi/.test(line) && /未运行/.test(line)), true);
  });
});

describe("doctorChecks", () => {
  test("fails when php-cgi or hosts is missing", () => {
    const checks = doctorChecks({
      config,
      nginxReady: true,
      phpReady: false,
      siteReady: true,
      hostsText: "127.0.0.1 localhost\n",
      listeners: [],
      missingProjects: [],
    });
    assert.equal(checks.find((item) => item.title === "PHP")?.ok, false);
    assert.equal(checks.find((item) => item.title === "域名")?.ok, false);
  });

  test("passes when files, hosts and ports look right", () => {
    const checks = doctorChecks({
      config,
      nginxReady: true,
      phpReady: true,
      siteReady: true,
      hostsText: "127.0.0.1 yn.test\n",
      listeners: [
        { port: 80, name: "nginx.exe", ours: true },
        { port: 4523, name: "php-cgi.exe", ours: true },
      ],
      missingProjects: [],
    });
    assert.equal(checks.every((item) => item.ok), true);
  });
});
