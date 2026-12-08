import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const appLayout = read("../app/(app)/layout.tsx");
const chatPage = read("../app/(app)/chat/page.tsx");
const chatError = read("../app/(app)/chat/error.tsx");
const notificationsPage = read("../app/(app)/notifications/page.tsx");
const supportPage = read("../app/(app)/support/page.tsx");

test("(app) layout provides the single <main> landmark for both guests and signed-in users", () => {
  const guestBranch = appLayout.split("if (isLoggedIn === null || !isLoggedIn)")[1]?.split("return (")[1]?.split("}\n\n  return (")[0];
  assert.ok(guestBranch, "guest branch exists in (app)/layout.tsx");
  assert.match(guestBranch, /<main\b/);
  assert.match(appLayout, /className=\{`resident-screen/);
  for (const [name, content] of [
    ["chat/page.tsx", chatPage],
    ["chat/error.tsx", chatError],
    ["notifications/page.tsx", notificationsPage],
    ["support/page.tsx", supportPage],
  ]) {
    assert.doesNotMatch(content, /<main\b/, `${name} must not nest <main> inside (app)/layout.tsx`);
  }
});
