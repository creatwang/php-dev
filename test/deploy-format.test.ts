import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { formatCommitLabel, formatDeployLine, hostOf } from "../dist/deploy-format.js";

describe("formatCommitLabel", () => {
  test("joins short id and the first line of the message", () => {
    assert.equal(formatCommitLabel("a1b2c3d4e5", "修复登录超时\n更多说明"), "a1b2c3d:修复登录超时");
  });

  test("prints only the short id when the message is missing", () => {
    assert.equal(formatCommitLabel("a1b2c3d4e5"), "a1b2c3d");
  });

  test("prints 无 when the commit is missing", () => {
    assert.equal(formatCommitLabel(), "无");
  });

  test("truncates to 40 characters", () => {
    const label = formatCommitLabel(
      "a1b2c3d4e5",
      "这是一段比较长的提交备注会被截断并且还要再长一点继续加长确保超过四十个字符",
    );
    assert.equal(label.length, 40);
    assert.equal(label.endsWith("..."), true);
    assert.equal(label.startsWith("a1b2c3d:"), true);
  });
});

describe("formatDeployLine", () => {
  test("prints group, host, job, result and commit label", () => {
    assert.equal(
      formatDeployLine({
        group: "测试服",
        host: "10.0.0.1",
        job: "pdms-back",
        status: "成功",
        commit: "a1b2c3d:修复登录超时",
      }),
      "测试服  10.0.0.1  pdms-back  成功  a1b2c3d:修复登录超时",
    );
  });
});

describe("hostOf", () => {
  test("reads the host from a Jenkins url", () => {
    assert.equal(hostOf("http://10.0.0.1:8080/"), "10.0.0.1");
  });
});
