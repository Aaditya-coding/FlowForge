import test from "node:test";
import assert from "node:assert/strict";
import { parseOAuthCallback } from "../src/api/oauthUtils.ts";

test("parseOAuthCallback extracts hash oauth_token and query oauth_error cleanly", () => {
  assert.deepEqual(parseOAuthCallback("", "#oauth_token=jwt.abc.xyz"), {
    token: "jwt.abc.xyz",
    error: null,
  });

  assert.deepEqual(
    parseOAuthCallback("?oauth_error=GitHub%20email%20not%20verified", ""),
    {
      token: null,
      error: "GitHub email not verified",
    },
  );

  assert.deepEqual(parseOAuthCallback("", ""), {
    token: null,
    error: null,
  });
});
