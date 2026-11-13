import { test, expect } from "@playwright/test";

// Browser-level proof of the two-tier brand token graph. globals.css writes the
// brand literals exactly once (as --brand and its four siblings) and every shadcn
// alias references them through var(); design-system.test.ts guards that as CSS
// *text*, but only a real browser proves the var() chain actually resolves to the
// brand source at paint time. The tokens live on :root, so a public page is enough.
test("computed brand tokens resolve to the brand source in a real browser", async ({ page }) => {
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
      brandHex: toHex(s.getPropertyValue("--brand").trim()),
      primaryHex: toHex(s.getPropertyValue("--primary").trim()),
      paintedPrimaryHex: toHex(paintedPrimary),
      ringHex: toHex(s.getPropertyValue("--ring").trim()),
      sidebarPrimaryHex: toHex(s.getPropertyValue("--sidebar-primary").trim()),
      brandHoverHex: toHex(s.getPropertyValue("--brand-hover").trim()),
    };
  });

  // The two-tier graph: every shadcn alias must land on the brand source, and
  // bg-primary must actually paint it.
  expect(resolved.primaryHex).toBe(resolved.brandHex);
  expect(resolved.paintedPrimaryHex).toBe(resolved.brandHex);
  expect(resolved.ringHex).toBe(resolved.brandHex);
  expect(resolved.sidebarPrimaryHex).toBe(resolved.brandHex);

  // ...and it must be the N00 blue. #0966D8, not the documented #0A66D8: the
  // hex -> oklch -> sRGB round trip loses one unit of red. Imperceptible; the
  // WCAG maths in DESIGN.md holds on this real value too.
  expect(resolved.brandHex).toBe("#0966D8");
  expect(resolved.brandHoverHex).toBe("#0855B5");
});
