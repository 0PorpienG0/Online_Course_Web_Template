// T4 — Prisma P2002 conflict detector.
//
// We duck-type the error shape instead of importing Prisma's
// `PrismaClientKnownRequestError` here. Importing the Prisma runtime into a
// pure predicate would drag a heavyweight dependency into every call site
// (including tests) just to check one string field, and would couple this
// module to whatever Prisma major version happens to be installed. Duck-
// typing keeps this trivially testable with plain object literals and lets
// it work unchanged across Prisma client versions/wrappers that preserve the
// `code` field.
//
// Used by the enroll action to distinguish an idempotent "already enrolled"
// unique-constraint conflict (P2002 on `@@unique([userId, courseId])`) from
// every other error (DB outage, etc.), which must NOT be treated as benign.

/** True iff `e` looks like a Prisma unique-constraint violation (code P2002). */
export function isUniqueViolation(e: unknown): boolean {
  return (
    typeof e === "object" &&
    e !== null &&
    "code" in e &&
    (e as { code?: unknown }).code === "P2002"
  );
}
