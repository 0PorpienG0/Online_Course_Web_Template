# @course/mobile-shell

Minimal Capacitor Android shell for the online-course platform (PR-C of the
locked shell build plan — the Android sibling of the Electron desktop
shell).

## What it is

A thin Capacitor Android shell that re-hosts the existing Next.js web app
via Capacitor's remote `server.url` — there is no local UI bundle. It
re-implements the SAME HMAC attestation wire contract as the Electron
desktop shell (`shells/desktop/`), signed independently in Kotlin as a
cross-side anti-drift check. Its three native jobs are:

1. **Sign + inject headers.** On exactly the two gated endpoints
   (`/api/video-protect/mint` and `/api/video-protect/heartbeat`), a
   document-start `fetch`-shim (`src/shim.ts`, bundled to
   `assets/shim.js`) intercepts the request and calls the native `Attest`
   plugin (`AttestPlugin.kt`) to get the four `x-shell-*` headers, which it
   then injects before the request goes out. The HMAC secret stays native
   (`ShellConfig`/`BuildConfig`) and never enters JS.
2. **Unconditional app-wide `FLAG_SECURE`** (`MainActivity.kt`) — blocks
   screenshots, screen recording, and the app-switcher thumbnail
   everywhere in the app. This also silently blacks out casting / external
   displays (accepted tradeoff, no per-screen toggle, no user message).
3. **Navigation locked to the baked origin.** Off-origin top-level
   navigation is handed to the system browser instead of loading in this
   FLAG_SECURE/bridge-bearing WebView; the shim is only injected on
   pages whose origin matches the baked origin.

## Build / run

```bash
npm install
npm run build:shim   # bundles src/shim.ts -> android/app/src/main/assets/shim.js
```

`npm run build:shim` **must** be run before building the APK, and
re-run whenever `src/shim.ts` changes — the packaged Android assets are
not regenerated automatically.

Then build the debug APK with the Android toolchain:

```bash
cd android && ./gradlew assembleDebug
```

This step requires the Android SDK + JDK, which are **not** available in
the CI dev box — run it on an Android-provisioned machine.

Other scripts:

```bash
npm test        # vitest run (shim-core unit tests)
npm run typecheck # tsc --noEmit
npm run sync     # cap sync
```

## Config / baking (S8)

- **Remote URL** — `SHELL_REMOTE_URL` env var. Bakes into both the TS
  `server.url` (`capacitor.config.ts`) and the native
  `BuildConfig.SHELL_REMOTE_URL` (via the `-PshellRemoteUrl` Gradle
  property or the same env var, read in `android/app/build.gradle`).
- **HMAC secret** — `ATTEST_SHELL_SECRET` env var / `-PattestShellSecret`
  Gradle property → `BuildConfig.ATTEST_SHELL_SECRET`, read only from
  native code (`ShellConfig.kt`), never exposed to the WebView's JS.
- For local emulator smoke testing, `localhost` on the host machine is
  reachable from the Android emulator at `http://10.0.2.2:<port>`.
  `capacitor.config.ts` sets `server.cleartext: true` to allow this
  cleartext http traffic (the baked production URL is expected to be
  https).
- The secret is a build-time-baked static value — extractable by design
  (soft v1, no rotation), matching the desktop shell.

## Automated tests (CI gate)

- **Kotlin `AttestSign` golden-vector + round-trip JUnit test**
  (`android/app/src/test/java/com/course/shell/AttestSignTest.kt`),
  pinned to the Android golden hex
  `2ea8d703e5b160d60bddeda9c0cf3a77591a79bafb7ad88862c7d8cc6ba1a897`. Run
  via `./gradlew test` on an Android/JDK box.
- **Kotlin `FullscreenPolicy` JUnit test**
  (`android/app/src/test/java/com/course/shell/FullscreenPolicyTest.kt`) —
  pins the pure enter/exit-fullscreen orientation decision (sensor-landscape
  + immersive on show, locked-portrait + bars on hide) and anti-drift-pins
  its plain-Int orientation constants against the real `ActivityInfo`
  values. Run via `./gradlew test`. The framework calls it feeds
  (`setRequestedOrientation`, `WindowInsetsController`) stay in
  `MainActivity` and are covered by manual smoke only.
- **TS `shim-core` vitest suite** (`src/shim-core.test.ts`, run via
  `npm test`).

Everything native beyond these suites — shim injection, `FLAG_SECURE`,
nav-lock, the plugin bridge round-trip, and the fullscreen
orientation/immersive behavior on a real device/emulator — is
verified by manual smoke test only (see below).

## Manual smoke DoD

- [ ] `npm install` && `npm run build:shim` && `npm test` && `npm run
      typecheck` all pass; `cd android && ./gradlew assembleDebug`
      produces a debug APK.
- [ ] **Fail-open baseline** (`ATTEST_ENFORCE` OFF, the prod default):
      install the APK pointed at the web app; the site loads and video
      plays normally — no existing user bricked.
- [ ] **Injection proof — CRITICAL, must toggle enforce ON at least once
      or injection is never actually proven:** with the server's
      `ATTEST_ENFORCE=1` and a MATCHING `ATTEST_SHELL_SECRET` baked into
      both server and APK: the real APK still plays video (its injected
      `x-shell-*` headers pass verification), while a bare mobile browser
      (or curl) hitting `/api/video-protect/mint` directly gets **403
      unattested**. (Before flipping enforce on, you can also confirm
      with enforce OFF that the server's `[attest] would-reject`-style
      log ACCEPTS the shim's headers.)
- [ ] **FLAG_SECURE:** attempt a screenshot / screen recording with the
      app open — the content is blacked out / excluded from capture.
- [ ] **Nav-lock:** trigger an off-origin top-level link — it opens in
      the system browser, NOT in the app WebView; on-origin nav stays
      in-app.
- [ ] **Fullscreen orientation + immersive:** the app is locked portrait
      everywhere; tapping a video's fullscreen control rotates to
      landscape and hides the status/nav bars (immersive); exiting
      fullscreen restores portrait with the bars back. The watermark
      overlay stays visible and screenshots stay blocked (FLAG_SECURE)
      throughout fullscreen. Confirm with the phone's system auto-rotate
      toggle BOTH on and off (forced via `setRequestedOrientation`, so it
      must rotate regardless).
- [ ] **Cookie persistence:** log in, kill + relaunch the app — session
      persists (Capacitor `CookieManager` default).
- [ ] Note: this is an UNSIGNED local debug (tracer-bullet) build. APK
      signing / keystore / Play Store / release CI are out of scope
      (deferred to PR-D). `ATTEST_ENFORCE` stays OFF in prod; the real
      cutover is a separate operator action gated on the S5 browser
      wall, not PR-C.
