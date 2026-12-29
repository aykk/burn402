import { expect, test, vi } from "vitest";
import { AnsError, logDidNotAnswer } from "./errors";

test("a log that is off or failing gave no answer", () => {
  expect(logDidNotAnswer(new AnsError("TL_UNAVAILABLE", "/v1/agents/a/status-token: fetch failed"))).toBe(true);
  expect(logDidNotAnswer(new AnsError("TL_UNAVAILABLE", "/v1/agents/a/status-token: HTTP 503"))).toBe(true);
});

test("a log that does not know the agent, or says something else is wrong, did answer", () => {
  expect(logDidNotAnswer(new AnsError("TL_UNAVAILABLE", "/v1/agents/a/status-token: HTTP 404"))).toBe(false);
  expect(logDidNotAnswer(new AnsError("AGENT_NOT_ACTIVE", "a is REVOKED"))).toBe(false);
  expect(logDidNotAnswer(new Error("TL_UNAVAILABLE: fetch failed"))).toBe(false);
});

test("an error from another copy of this module is still recognised", async () => {
  vi.resetModules();
  const other = await import("./errors");
  const error = new other.AnsError("TL_UNAVAILABLE", "/v1/agents/a/status-token: fetch failed");
  expect(error).not.toBeInstanceOf(AnsError);
  expect(logDidNotAnswer(error)).toBe(true);
});
