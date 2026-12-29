import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runJenkinsJob } from "../dist/jenkins.js";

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
      if (url.endsWith("/crumbIssuer/api/json")) {
        return jsonResponse({ crumbRequestField: "Jenkins-Crumb", crumb: "abc" });
      }
      if (url.endsWith("/job/pdms-back/build") && init?.method === "POST") {
        return new Response(null, {
          status: 201,
          headers: { location: "http://10.0.0.1:8080/queue/item/9/" },
        });
      }
      if (url.endsWith("/queue/item/9/api/json")) {
        return jsonResponse({ executable: { number: 12, url: "http://10.0.0.1:8080/job/pdms-back/12/" } });
      }
      if (url.endsWith("/job/pdms-back/12/api/json")) {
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

  test("reports unauthorized credentials", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/crumbIssuer/api/json")) return new Response("no", { status: 401 });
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
    assert.match(result.error ?? "", /未授权/);
  });

  test("reports a missing job", async () => {
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("/crumbIssuer/api/json")) return new Response("missing", { status: 404 });
      if (url.endsWith("/job/missing/build") && init?.method === "POST") {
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
});
