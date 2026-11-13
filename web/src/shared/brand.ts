// Shared white-label brand config. Plain constants, server-safe (no
// "use client", no runtime dependency) so both server and client components
// can import it directly — notably features/auth/brand-panel.tsx, the
// cinematic "studio" panel on the split login screen.
//
// This is a template: the product is provisioned per-tutor, and the brand
// name/tagline must come from configuration, never a hardcoded fake identity.
// Env vars are read once at module load, which is fine for both the Next.js
// server (env is process-wide) and a static client bundle (NEXT_PUBLIC_*
// vars are inlined at build time).

export const brand = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME ?? "Online Course Platform",
  tagline: process.env.NEXT_PUBLIC_BRAND_TAGLINE ?? "พื้นที่เรียนส่วนตัวของคุณ",
};
