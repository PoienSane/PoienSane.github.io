import test from "node:test";
import assert from "node:assert/strict";
import { supabaseHeaders } from "../src/lib/api-headers.ts";

test("publishable API keys use apikey without a JWT Authorization header", () => {
  const headers = supabaseHeaders({}, "sb_publishable_test");
  assert.equal(headers.get("apikey"), "sb_publishable_test");
  assert.equal(headers.has("Authorization"), false);
});

test("legacy JWT keys retain Bearer auth and caller headers are preserved", () => {
  const key = "eyJhbGciOiJIUzI1NiJ9.payload.signature";
  const headers = supabaseHeaders({ headers: { "x-test": "yes" } }, key);
  assert.equal(headers.get("apikey"), key);
  assert.equal(headers.get("authorization"), `Bearer ${key}`);
  assert.equal(headers.get("x-test"), "yes");
});
