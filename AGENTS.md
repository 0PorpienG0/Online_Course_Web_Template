# Online Course Web Template

A fully-closed, enrolled-only secure online-learning platform for Thai tutors
and their students. Tutors provision students; there is no public
signup/commerce. Courses are Chapter → Lesson → Video. Students watch
DRM-lite HLS video behind a forensic watermark and a watch-time budget cap,
inside native Capacitor (mobile) / Electron (desktop) shells for OS-level
capture-blocking. UI copy is Thai-first (~90% Thai on-screen text).

The product lives entirely under `web/` (Next.js 16 / React 19 / Tailwind v4
/ shadcn + Base UI / Prisma / better-auth / vitest + Playwright). Read
`web/AGENTS.md` and `web/CLAUDE.md` before working in that directory — they
carry stack-specific and design-system rules that apply there, not here.

## Design

`DESIGN.md` (repo root) governs ALL visual/UI decisions — fonts, colors,
spacing, radius, motion. Do not deviate without explicit user approval.
`REDESIGN-PLAN.md` (repo root) is the redesign plan of record.

## Project knowledge — `wiki/`

`wiki/` is a compiled knowledge base about this project's history and
decisions (product direction, architecture, past design reviews). It is
reference material, not a maintenance task — nobody is ingesting sources or
compiling articles here.

When discussing anything about this project, **read `wiki/index.md` first**
and treat it as the primary source. Only if it's insufficient, follow its
links into the corresponding `wiki/<topic>/` articles for more detail.
