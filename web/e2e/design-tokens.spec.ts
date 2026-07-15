import { test, expect } from "@playwright/test";

// Browser-level proof of the two-tier ember token graph. globals.css writes the
// ember literals exactly once (as --ember and its four siblings) and every shadcn
// alias references them through var(); design-system.test.ts guards that as CSS
// *text*, but only a real browser proves the var() chain actually resolves to the
// ember source at paint time. The tokens live on :root, so a public page is enough.
test("computed ember tokens resolve to the ember source in a real browser", async ({ page }) => {
  await page.goto("/login");

  const resolved = await page.evaluate(() => {
    // getComputedStyle resolves the var() chain to a colour string, but to get the
    // real sRGB bytes the user's screen receives, paint each token into a canvas.
    const toHex = (css: string) => {
      const c = document.createElement("canvas");
      c.width = c.height = 1;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0").toUpperCase()).join("");
    };

    const s = getComputedStyle(document.documentElement);
    const probe = document.createElement("div");
    probe.className = "bg-primary";
    document.body.appendChild(probe);
    const paintedPrimary = getComputedStyle(probe).backgroundColor;
    probe.remove();

    return {
      emberHex: toHex(s.getPropertyValue("--ember").trim()),
      primaryHex: toHex(s.getPropertyValue("--primary").trim()),
      paintedPrimaryHex: toHex(paintedPrimary),
      ringHex: toHex(s.getPropertyValue("--ring").trim()),
      sidebarPrimaryHex: toHex(s.getPropertyValue("--sidebar-primary").trim()),
      emberHoverHex: toHex(s.getPropertyValue("--ember-hover").trim()),
    };
  });

  // The two-tier graph: every shadcn alias must land on the ember source, and
  // bg-primary must actually paint it.
  expect(resolved.primaryHex).toBe(resolved.emberHex);
  expect(resolved.paintedPrimaryHex).toBe(resolved.emberHex);
  expect(resolved.ringHex).toBe(resolved.emberHex);
  expect(resolved.sidebarPrimaryHex).toBe(resolved.emberHex);

  // ...and it must be the DARKENED ember. #A85F23, not the documented #A85F24:
  // the hex -> oklch -> sRGB round trip loses one unit of blue (Chrome and an
  // independent converter agree on 23). Imperceptible, and the WCAG maths that
  // put the primary-button label over 4.5:1 was run on this real value.
  expect(resolved.emberHex).toBe("#A85F23");
  expect(resolved.emberHoverHex).toBe("#94521F");
});
