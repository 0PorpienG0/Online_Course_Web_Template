import { describe, it, expect } from "vitest";
import { buildInviteText } from "./invite-text";

// D7: pure invite-text builder. Output must contain the login URL, email, and
// temp password verbatim, tell the recipient a new password is required on
// first login, and trim any accidental whitespace in the inputs.

describe("buildInviteText", () => {
  it("produces the canonical exact string", () => {
    const text = buildInviteText({
      loginUrl: "https://example.com/login",
      email: "student@example.com",
      tempPassword: "Ab3$xyz9Qw2!",
    });
    expect(text).toBe(
      "Sign in at https://example.com/login with your email (student@example.com) and this temporary password: Ab3$xyz9Qw2! — you'll be asked to set a new password the first time you log in."
    );
  });

  it("contains the login URL, email, and temp password", () => {
    const text = buildInviteText({
      loginUrl: "https://app.example.com/login",
      email: "alice@example.com",
      tempPassword: "Temp-Pass-1234",
    });
    expect(text).toContain("https://app.example.com/login");
    expect(text).toContain("alice@example.com");
    expect(text).toContain("Temp-Pass-1234");
  });

  it("mentions setting a new password on first login", () => {
    const text = buildInviteText({
      loginUrl: "https://example.com/login",
      email: "student@example.com",
      tempPassword: "Ab3$xyz9Qw2!",
    });
    expect(text).toMatch(/new password/i);
    expect(text).toMatch(/first time/i);
  });

  it("trims whitespace from all inputs", () => {
    const text = buildInviteText({
      loginUrl: "  https://example.com/login  ",
      email: "  student@example.com  ",
      tempPassword: "  Ab3$xyz9Qw2!  ",
    });
    expect(text).toBe(
      "Sign in at https://example.com/login with your email (student@example.com) and this temporary password: Ab3$xyz9Qw2! — you'll be asked to set a new password the first time you log in."
    );
  });
});
