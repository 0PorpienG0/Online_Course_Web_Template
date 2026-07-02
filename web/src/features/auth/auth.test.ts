import { describe, it, expect, vi } from "vitest";

// `auth.ts` imports `server-only` (throws outside an RSC graph) and pulls in the
// real Prisma client (needs DATABASE_URL at construction). Stub both so this
// stays a pure wiring assertion with no DB dependency.
vi.mock("server-only", () => ({}));
vi.mock("@/shared/db/client", () => ({ prisma: {} }));

import { auth } from "./auth";

// A3 regression: enabling the Better Auth `admin()` plugin must expose the
// server-side `createUser` primitive the register action (T4) depends on. If the
// plugin ever gets dropped or misordered, this trips.
describe("auth admin plugin wiring", () => {
  it("exposes auth.api.createUser once the admin() plugin is enabled", () => {
    expect(typeof auth.api.createUser).toBe("function");
  });
});
