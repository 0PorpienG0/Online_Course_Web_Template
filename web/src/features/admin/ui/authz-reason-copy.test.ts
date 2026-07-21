// CQ1 — pins the shared authz reason copy that every admin form spreads.
// Byte-for-byte content is load-bearing: enroll/register/revoke forms all
// rely on these exact strings.

import { describe, it, expect } from "vitest";
import { authzReasonCopy } from "./authz-reason-copy";

describe("authzReasonCopy", () => {
  it("has the shared unauthorized copy", () => {
    expect(authzReasonCopy.unauthorized).toBe("คุณยังไม่ได้เข้าสู่ระบบ");
  });

  it("has the shared admin_only copy", () => {
    expect(authzReasonCopy.admin_only).toBe("สำหรับผู้ดูแลระบบเท่านั้น");
  });
});
