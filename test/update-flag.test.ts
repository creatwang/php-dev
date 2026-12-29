import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parseUpdateFlag } from "../dist/update-flag.js";

describe("parseUpdateFlag", () => {
  test("treats a missing flag as a full update", () => {
    assert.equal(parseUpdateFlag(), "all");
  });

  test("accepts domain, nginx, project and php flags", () => {
    assert.equal(parseUpdateFlag("-domain"), "domain");
    assert.equal(parseUpdateFlag("--domain"), "domain");
    assert.equal(parseUpdateFlag("-nginx"), "nginx");
    assert.equal(parseUpdateFlag("--nginx"), "nginx");
    assert.equal(parseUpdateFlag("-project"), "project");
    assert.equal(parseUpdateFlag("--project"), "project");
    assert.equal(parseUpdateFlag("-php"), "php");
    assert.equal(parseUpdateFlag("--php"), "php");
  });

  test("rejects an unknown flag", () => {
    assert.throws(
      () => parseUpdateFlag("-port"),
      /pdev update -domain/,
    );
  });
});
