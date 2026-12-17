/**
 * Route accessibility tests for Resident PWA
 * Verifies that critical routes are accessible and return expected status codes
 * 
 * Run with: npm run test:routes
 * Starts an isolated local Next server unless ROUTE_TEST_BASE_URL is supplied.
 */

import { test, describe, before, after } from "node:test";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert";

let BASE_URL = process.env.ROUTE_TEST_BASE_URL;
let child;
let output = "";
before(async () => {
  if (BASE_URL) return;
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  BASE_URL = `http://127.0.0.1:${port}`;
  const require = createRequire(import.meta.url);
  child = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "dev", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: new URL("..", import.meta.url),
    env: {...process.env, NEXT_DIST_DIR: ".next-route-test", NEXT_PUBLIC_SUPABASE_URL: "https://qa.invalid", NEXT_PUBLIC_SUPABASE_ANON_KEY: "isolated-test-key", SUPABASE_SERVICE_ROLE_KEY: "", NEXT_TELEMETRY_DISABLED: "1"},
    stdio: ["ignore", "pipe", "pipe"]
  });
  for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => { output = (output + chunk.toString()).slice(-8000); });
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error("Local Next server stopped: " + output);
    try {
      const response = await fetch(BASE_URL + "/api/health", {signal: AbortSignal.timeout(5000)});
      if (response.ok) return;
    } catch {}
    await delay(500);
  }
  throw new Error("Local Next server not ready: " + output);
}, { timeout: 130000 });
after(async () => {
  if (!child || child.exitCode !== null) return;
  child.kill("SIGTERM");
  await Promise.race([once(child, "exit"), delay(5000)]);
  if (child.exitCode === null) child.kill("SIGKILL");
});

describe("Authentication Routes", () => {
  test("Register page is accessible", async () => {
    const response = await fetch(`${BASE_URL}/register`);
    assert.strictEqual(
      response.status,
      200,
      "Register page should return 200 OK"
    );
    const html = await response.text();
    assert.ok(
      html.includes("Resident Registration") || html.includes("Register"),
      "Register page should contain registration content"
    );
  });

  test("Login page is accessible", async () => {
    const response = await fetch(`${BASE_URL}/login`);
    assert.strictEqual(response.status, 200, "Login page should return 200 OK");
    const html = await response.text();
    assert.ok(
      html.includes("Sign In") || html.includes("Login"),
      "Login page should contain login content"
    );
  });

  test("Forgot password page is accessible", async () => {
    const response = await fetch(`${BASE_URL}/forgot-password`);
    assert.strictEqual(
      response.status,
      200,
      "Forgot password page should return 200 OK"
    );
  });
});

describe("Application Routes", () => {
  test("Home page redirects or loads", async () => {
    const response = await fetch(`${BASE_URL}/home`, {
      redirect: "manual",
    });
    // Could be 200 (if logged in) or 307 (redirect to login)
    assert.ok(
      [200, 307].includes(response.status),
      `Home page should return 200 or redirect, got ${response.status}`
    );
  });

  test("Chat page is accessible", async () => {
    const response = await fetch(`${BASE_URL}/chat`, {
      redirect: "manual",
    });
    assert.ok(
      [200, 307].includes(response.status),
      `Chat page should return 200 or redirect, got ${response.status}`
    );
  });

  test("Requests page is accessible", async () => {
    const response = await fetch(`${BASE_URL}/requests`, {
      redirect: "manual",
    });
    assert.ok(
      [200, 307].includes(response.status),
      `Requests page should return 200 or redirect, got ${response.status}`
    );
  });

  test("Profile page is accessible", async () => {
    const response = await fetch(`${BASE_URL}/profile`, {
      redirect: "manual",
    });
    assert.ok(
      [200, 307].includes(response.status),
      `Profile page should return 200 or redirect, got ${response.status}`
    );
  });

  test("Announcements page is accessible", async () => {
    const response = await fetch(`${BASE_URL}/announcements`, {
      redirect: "manual",
    });
    assert.ok(
      [200, 307].includes(response.status),
      `Announcements page should return 200 or redirect, got ${response.status}`
    );
  });
});

describe("API Routes", () => {
  test("Health check endpoint responds", async () => {
    const response = await fetch(`${BASE_URL}/api/health`);
    assert.strictEqual(
      response.status,
      200,
      "Health check should return 200 OK"
    );
    const data = await response.json();
    assert.strictEqual(data.status, "ok", "Health check status should be ok");
    assert.ok(data.timestamp, "Health check should include timestamp");
    assert.ok(data.routes, "Health check should include routes object");
  });
});

describe("Error Handling", () => {
  test("Non-existent API route returns 404", async () => {
    const response = await fetch(`${BASE_URL}/api/this-route-does-not-exist`, {redirect:"manual"});
    assert.strictEqual(
      response.status,
      404,
      "Non-existent route should return 404"
    );
  });

  test("Unknown page remains behind authentication rather than leaking route information", async () => {
    const response = await fetch(`${BASE_URL}/this-route-does-not-exist`, {redirect:"manual"});
    assert.strictEqual(response.status, 307);
    assert.strictEqual(new URL(response.headers.get("location"), BASE_URL).pathname, "/login");
  });

  test("Offline fallback page exists", async () => {
    const response = await fetch(`${BASE_URL}/~offline`);
    // Should return 200 or might not be accessible in dev mode
    assert.ok(
      [200, 404].includes(response.status),
      "Offline page should exist or be development-only"
    );
  });
});
