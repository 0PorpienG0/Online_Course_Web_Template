// CQ1 — the admin authz reason strings that are identical across every admin
// form (enroll / register / revoke). Feature- and action-specific reasons
// (not_staff/not_owner wording, plus per-feature reasons like email_in_use)
// stay inline in each form and are spread on top of this base.
export const authzReasonCopy: Record<string, string> = {
  unauthorized: "คุณยังไม่ได้เข้าสู่ระบบ",
  admin_only: "สำหรับผู้ดูแลระบบเท่านั้น",
};
