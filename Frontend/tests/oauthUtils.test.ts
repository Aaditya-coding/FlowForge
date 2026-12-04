import test from "node:test";
import assert from "node:assert/strict";
import { parseOAuthCallback, sanitizePostLoginPath } from "../src/api/oauthUtils.ts";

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

test("sanitizePostLoginPath restricts post-OAuth redirects to internal /app routes", () => {
  assert.equal(sanitizePostLoginPath("/app/workflows/123"), "/app/workflows/123");
  assert.equal(sanitizePostLoginPath("/app"), "/app");
  assert.equal(sanitizePostLoginPath("https://evil.com/phish"), "/app");
  assert.equal(sanitizePostLoginPath("//evil.com"), "/app");
  assert.equal(sanitizePostLoginPath(null), "/app");
});
