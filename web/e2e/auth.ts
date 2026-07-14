import { type Page, expect } from "@playwright/test";

// Shared e2e sign-in helper. The public sign-up UI is being removed, so specs
// no longer create their user through the browser — they seed one directly
// via db.ts's seedAuthUser (e2e/db-cli.ts's mkauthuser) and sign in through
// the real, sign-in-only /login form. Mirrors the inline login() helper this
// suite already used in e2e/watch-inplace-switching.spec.ts (same
// placeholders, submit selector, and landing-URL assertion) — pulled out here
// so every spec shares one implementation instead of redefining it inline.
// The form no longer has a "Sign up" toggle button to click past — do not add
// one back.
export async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login");
  await page.getByPlaceholder("Email").fill(email);
  await page.getByPlaceholder("Password (min 8 chars)").fill(password);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/$/);
}
