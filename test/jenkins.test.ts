import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { openJenkinsSession, runJenkinsJob } from "../dist/jenkins.js";

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("runJenkinsJob", () => {
  test("triggers a job, waits for the build and reads the commit", async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url.includes("/crumbIssuer/api/json")) {
        return jsonResponse({ crumbRequestField: "Jenkins-Crumb", crumb: "abc" });
      }
      if (url.includes("/job/pdms-back/build") && init?.method === "POST") {
        return new Response(null, {
          status: 201,
          headers: { location: "http://10.0.0.1:8080/queue/item/9/" },
        });
      }
      if (url.includes("/queue/item/9/api/json")) {
        return jsonResponse({ executable: { number: 12, url: "http://10.0.0.1:8080/job/pdms-back/12/" } });
      }
      if (url.includes("/job/pdms-back/12/api/json")) {
        return jsonResponse({
          building: false,
          result: "SUCCESS",
          actions: [{ lastBuiltRevision: { SHA1: "a1b2c3d4e5f6" } }],
          changeSets: [{ items: [{ commitId: "a1b2c3d4e5f6", msg: "修复登录超时" }] }],
        });
      }
      return new Response("missing", { status: 404 });
    };

    const result = await runJenkinsJob({
      url: "http://10.0.0.1:8080",
      user: "admin",
      token: "token-a",
      job: "pdms-back",
      fetchImpl,
      pollMs: 1,
      timeoutMs: 1000,
    });

    assert.equal(result.status, "成功");
    assert.equal(result.sha, "a1b2c3d4e5f6");
    assert.equal(result.message, "修复登录超时");
    assert.equal(calls.some((item) => item.startsWith("POST ")), true);
  });

  test("returns the build url and console tail when the build fails", async () => {
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("/crumbIssuer/api/json")) {
        return jsonResponse({ crumbRequestField: "Jenkins-Crumb", crumb: "abc" });
      }
      if (url.includes("/job/pdms-back/build") && init?.method === "POST") {
        return new Response(null, {
          status: 201,
          headers: { location: "http://10.0.0.1:8080/queue/item/9/" },
        });
      }
      if (url.includes("/queue/item/9/api/json")) {
        return jsonResponse({ executable: { number: 12, url: "http://10.0.0.1:8080/job/pdms-back/12/" } });
      }
      if (url.includes("/job/pdms-back/12/consoleText")) {
        return new Response("step 1\nstep 2\nERROR: build failed\n", { status: 200 });
      }
      if (url.includes("/job/pdms-back/12/api/json")) {
        return jsonResponse({
          building: false,
          result: "FAILURE",
          actions: [{ lastBuiltRevision: { SHA1: "d4e5f6a7b8c9" } }],
          changeSets: [{ items: [{ commitId: "d4e5f6a7b8c9", msg: "更新首页接口" }] }],
        });
      }
      return new Response("missing", { status: 404 });
    };

    const result = await runJenkinsJob({
      url: "http://10.0.0.1:8080",
      user: "admin",
      token: "token-a",
      job: "pdms-back",
      fetchImpl,
      pollMs: 1,
      timeoutMs: 1000,
    });

    assert.equal(result.status, "失败");
    assert.equal(result.buildUrl, "http://10.0.0.1:8080/job/pdms-back/12/");
    assert.match(result.logTail ?? "", /ERROR: build failed/);
  });

  test("reports unauthorized credentials", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/crumbIssuer/api/json")) return new Response("no", { status: 401 });
      return new Response("no", { status: 401 });
    };

    const result = await runJenkinsJob({
      url: "http://10.0.0.1:8080",
      user: "admin",
      token: "bad",
      job: "pdms-back",
      fetchImpl,
      pollMs: 1,
      timeoutMs: 1000,
    });

    assert.equal(result.status, "失败");
    assert.match(result.error ?? "", /Token 可能已过期或被撤销/);
    assert.match(result.error ?? "", /pdev-deploy.yml/);
  });

  test("reports a missing job", async () => {
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("/crumbIssuer/api/json")) return new Response("missing", { status: 404 });
      if (url.includes("/job/missing/build") && init?.method === "POST") {
        return new Response("missing", { status: 404 });
      }
      return new Response("missing", { status: 404 });
    };

    const result = await runJenkinsJob({
      url: "http://10.0.0.1:8080",
      user: "admin",
      token: "token-a",
      job: "missing",
      fetchImpl,
      pollMs: 1,
      timeoutMs: 1000,
    });

    assert.equal(result.status, "失败");
    assert.match(result.error ?? "", /missing/);
  });

  test("reuses one crumb for two jobs on the same Jenkins", async () => {
    let crumbCalls = 0;
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("/crumbIssuer/api/json")) {
        crumbCalls += 1;
        return jsonResponse({ crumbRequestField: "Jenkins-Crumb", crumb: "abc" });
      }
      if (url.includes("/build") && init?.method === "POST") {
        const job = url.includes("pdms-front") ? "pdms-front" : "pdms-back";
        return new Response(null, {
          status: 201,
          headers: { location: `http://10.0.0.1:8080/queue/item/${job}/` },
        });
      }
      if (url.includes("/queue/item/")) {
        const job = url.includes("pdms-front") ? "pdms-front" : "pdms-back";
        return jsonResponse({ executable: { url: `http://10.0.0.1:8080/job/${job}/1/` } });
      }
      if (url.includes("/api/json")) {
        return jsonResponse({
          building: false,
          result: "SUCCESS",
          actions: [{ lastBuiltRevision: { SHA1: "a1b2c3d4e5f6" } }],
          changeSets: [{ items: [{ commitId: "a1b2c3d4e5f6", msg: "修复登录超时" }] }],
        });
      }
      return new Response("missing", { status: 404 });
    };

    const session = await openJenkinsSession({
      url: "http://10.0.0.1:8080",
      user: "admin",
      token: "token-a",
      fetchImpl,
    });
    await Promise.all([
      runJenkinsJob({ url: "http://10.0.0.1:8080", user: "admin", token: "token-a", job: "pdms-back", fetchImpl, session, pollMs: 1, timeoutMs: 1000 }),
      runJenkinsJob({ url: "http://10.0.0.1:8080", user: "admin", token: "token-a", job: "pdms-front", fetchImpl, session, pollMs: 1, timeoutMs: 1000 }),
    ]);
    assert.equal(crumbCalls, 1);
  });
});
