import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const middleware = read("../middleware.ts");
const communityActions = read("../app/(dashboard)/community/actions.ts");
const purokPage = read("../app/(dashboard)/community/purok/page.tsx");
const sidebar = read("../components/layout/Sidebar.tsx");
const header = read("../components/layout/Header.tsx");
const dashboardLayout = read("../app/(dashboard)/layout.tsx");

test("admin middleware does not redirect /api/* routes to /login HTML", () => {
  assert.match(middleware, /const isApiRoute = pathname\.startsWith\("\/api\/"\)/);
  assert.match(middleware, /if \(isApiRoute\)/);
  const apiBranch = middleware.split("if (isApiRoute) {")[1]?.split("if (user && !isPublic")[0];
  assert.ok(apiBranch);
  assert.doesNotMatch(apiBranch, /redirectWithCookies/);
  assert.match(apiBranch, /status:\s*403/);
  assert.match(apiBranch, /return response/);
});

test("savePurok enforces RBAC and purok actions handle missing president_name column", () => {
  const saveSection = communityActions.split("export async function savePurok(")[1]?.split("async function communityGuard")[0];
  assert.ok(saveSection);
  assert.match(saveSection, /checkUserPermission\(user\.id,\s*"community",\s*requiredAction\)/);
  assert.match(communityActions, /isMissingPresidentNameColumn/);
  const fetchStatsSection = communityActions.split("export async function fetchPurokStats(")[1]?.split("export async function savePurok(")[0];
  assert.ok(fetchStatsSection);
  assert.match(fetchStatsSection, /if \(purokErr\) throw new Error/);
});

test("purok modal exposes dialog ARIA semantics and error alert banner", () => {
  assert.match(purokPage, /role="dialog"/);
  assert.match(purokPage, /aria-modal="true"/);
  assert.match(purokPage, /role="alert"/);
});

test("admin dashboard shell collapses sidebar on mobile with header menu toggle", () => {
  assert.match(sidebar, /hidden md:flex/);
  assert.match(sidebar, /admin:toggle-sidebar/);
  assert.match(header, /Open navigation menu/);
  assert.match(dashboardLayout, /min-w-0/);
});
