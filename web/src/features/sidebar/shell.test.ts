// Pure-function tests for shell.ts helpers — no rendering, no jsdom.
//
// isParentNavActive covers the admin sub-nav's "deepest match wins" rule: when
// the "ผู้ดูแล" row expands into 5 child rows, a route claimed by a child must
// NOT also light up the parent. isNavItemActive itself is untouched and
// already covered by app-sidebar.contract.test.tsx for the non-admin rows.

import { describe, expect, it } from "vitest";

import { isParentNavActive } from "./shell";

const ADMIN_CHILDREN = [
  "/admin/courses",
  "/admin/enroll",
  "/admin/register",
  "/admin/revoke",
  "/admin/leases",
];

describe("isParentNavActive", () => {
  it("marks the parent active on the hub route itself, where no child claims it", () => {
    expect(isParentNavActive("/admin", "/admin", ADMIN_CHILDREN)).toBe(true);
  });

  it("does not mark the parent active when a child exact-matches the route", () => {
    expect(isParentNavActive("/admin/courses", "/admin", ADMIN_CHILDREN)).toBe(false);
  });

  it("does not mark the parent active when a child prefix-matches a nested route", () => {
    expect(isParentNavActive("/admin/courses/abc123", "/admin", ADMIN_CHILDREN)).toBe(false);
  });

  it("suppresses the parent for each of the other four children in turn", () => {
    expect(isParentNavActive("/admin/enroll", "/admin", ADMIN_CHILDREN)).toBe(false);
    expect(isParentNavActive("/admin/register", "/admin", ADMIN_CHILDREN)).toBe(false);
    expect(isParentNavActive("/admin/revoke", "/admin", ADMIN_CHILDREN)).toBe(false);
    expect(isParentNavActive("/admin/leases/xyz", "/admin", ADMIN_CHILDREN)).toBe(false);
  });

  it("falls back to the parent on an admin-adjacent route no child claims", () => {
    expect(isParentNavActive("/admin/kit/foo", "/admin", ADMIN_CHILDREN)).toBe(true);
  });

  it("is false for both parent and children on an unrelated route", () => {
    expect(isParentNavActive("/courses", "/admin", ADMIN_CHILDREN)).toBe(false);
  });
});
