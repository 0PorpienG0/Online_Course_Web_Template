/**
 * Electron main process for the desktop shell (PR-B).
 *
 * This shell has NO renderer UI of its own — it loads the remote web app
 * directly in a BrowserWindow and does exactly three jobs:
 *   1. Enable OS-level content protection (S2).
 *   2. Sign + inject HMAC attestation headers on the two gated API
 *      endpoints (SB4), using the persistent default session (S6).
 *   3. Load the remote URL and handle standard window lifecycle.
 *
 * The shell secret (SB3, baked at build time) is only ever read here, in
 * the main process. There is no preload script and no renderer bridge, so
 * the secret can never reach renderer JS.
 */
import { app, BrowserWindow, session } from "electron";
import { buildAttestHeaders } from "./attest-sign";
import { config } from "./config";

let mainWindow: BrowserWindow | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    autoHideMenuBar: true,
    webPreferences: {
      // Secure defaults — no renderer access to Node/Electron internals or
      // the main-process closure holding the shell secret.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // S2: block OS-level screen capture/recording of this window. Must be set
  // on the window before/around load so protection is active immediately.
  mainWindow.setContentProtection(true);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.loadURL(config.remoteUrl);
}

// SB4: sign and inject x-shell-* attestation headers on exactly the two
// gated endpoints (mint + heartbeat). Uses session.defaultSession, which
// persists to disk — S6: cookies must survive app restarts, so we
// deliberately do NOT use an in-memory/ephemeral partition.
//
// Registered from within app.whenReady() — session.defaultSession is only
// valid after the app 'ready' event; touching it at module load would throw.
function registerAttestInjection(): void {
  // Only ever sign requests to our own app origin. onBeforeSendHeaders fires
  // for EVERY request in the default session (including renderer-initiated
  // ones to third-party hosts), so gating on pathname alone could leak the
  // HMAC signature to any host that happens to share a gated path. A malformed
  // baked remoteUrl leaves remoteOrigin null → we inject nowhere (fail-safe:
  // the server fails open, so playback still works, just unattested).
  let remoteOrigin: string | null = null;
  try {
    remoteOrigin = new URL(config.remoteUrl).origin;
  } catch {
    remoteOrigin = null;
  }

  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    try {
      const u = new URL(details.url);
      if (
        remoteOrigin !== null &&
        u.origin === remoteOrigin &&
        config.gatedPaths.includes(u.pathname)
      ) {
        // SB3: the secret is read from the baked config and never leaves
        // this main-process closure.
        const attestHeaders = buildAttestHeaders({
          method: details.method,
          path: u.pathname,
          secret: config.shellSecret,
          platform: config.platform,
          version: config.version,
        });
        Object.assign(details.requestHeaders, attestHeaders);
      }
    } catch {
      // Non-standard/unparseable URL — pass through untouched rather than
      // breaking the request pipeline.
    }
    callback({ requestHeaders: details.requestHeaders });
  });
}

app.whenReady().then(() => {
  registerAttestInjection();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
