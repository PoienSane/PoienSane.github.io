import test from "node:test";
import assert from "node:assert/strict";
import { ensureIdentity, getToken, setToken } from "../src/lib/identity.ts";

test("a persisted identity is reused without another creation request", async () => {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  setToken("persisted-test-token");
  const [first, second] = await Promise.all([ensureIdentity(), ensureIdentity()]);
  assert.equal(first, "persisted-test-token");
  assert.equal(second, "persisted-test-token");
  assert.equal(getToken(), "persisted-test-token");
  assert.equal(values.get("ws-player-token-v2"), "persisted-test-token");
  delete globalThis.localStorage;
});
