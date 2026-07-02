# @course/desktop-shell

Minimal Electron desktop shell for the online-course platform (PR-B of the
locked shell build plan).

## What it is

A thin Electron + TypeScript wrapper — no web framework, no custom
renderer/HTML UI. It loads the existing Next.js web app (a baked remote URL)
directly in a `BrowserWindow`. Its jobs, implemented in later subtasks:

- Enable OS-level content-protection (block screen capture/recording of the
  window).
- Sign and inject HMAC headers on exactly two gated API endpoints
  (`/api/video-protect/mint` and `/api/video-protect/heartbeat`) — see
  `src/config.ts` for the gated paths and baked config (remote URL, shell
  secret, platform, version).

This package currently contains only the scaffold + config + toolchain
(`package.json`, `tsconfig.json`, `src/config.ts`, placeholder
`src/main.ts`). The Electron main-process logic (window creation,
content-protection, header signing/injection) is implemented in a later
subtask.

## Build / run

```bash
npm install
npm run build     # tsc -> dist/
npm start         # electron .
```

Other scripts:

```bash
npm run typecheck # tsc --noEmit
npm test          # vitest run
```

## Notes

- This is a **tracer-bullet, unsigned local build**. Code-signing and
  notarization are out of scope for this subtask.
- Override the remote URL for local smoke testing with the
  `SHELL_REMOTE_URL` environment variable (defaults to a placeholder URL —
  see `src/config.ts`).
- The HMAC secret is a build-time-baked static value
  (`ATTEST_SHELL_SECRET`), no rotation, extractable by design (soft v1).

## Manual smoke DoD

This shell is not unit-testable end-to-end — only the HMAC module
(`src/attest-sign.ts`) has automated tests. Window creation, content
protection, and header injection are verified by manual smoke test:

- [ ] **Build**: `npm install` && `npm run build` completes with no errors
      and produces `dist/main.js`.
- [ ] **Fail-open baseline**: with the server's `ATTEST_ENFORCE` OFF
      (default), run `SHELL_REMOTE_URL=<web app url> npm start`. The shell
      boots, loads the site in its BrowserWindow, and video plays normally —
      confirms fail-open is preserved and no existing user is bricked.
- [ ] **Enforced attestation**: flip the server's `ATTEST_ENFORCE=1` (with a
      matching `ATTEST_SHELL_SECRET` baked into both the server and this
      shell's build). The real Electron shell still plays video normally
      (its injected `x-shell-*` headers pass verification). Separately, a
      bare browser (or curl) hitting `/api/video-protect/mint` directly
      gets **403 unattested** — confirms the gate actually blocks
      non-shell clients.
- [ ] **Content protection**: with the shell running, attempt an OS-level
      screen capture/recording of the window (e.g. macOS screenshot/screen
      recording, Windows Snipping Tool / Game Bar capture). The window's
      content should appear blacked out / excluded from the capture,
      confirming `setContentProtection(true)` is active.
- [ ] Note: this is an unsigned local tracer-bullet build. Code-signing,
      notarization, and installer packaging are out of scope for this
      subtask.
