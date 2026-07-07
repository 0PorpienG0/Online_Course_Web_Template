import type { CapacitorConfig } from "@capacitor/cli";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// Minimal `.env` loader — the Capacitor CLI does not read `.env` on its own,
// so without this `SHELL_REMOTE_URL` is undefined at `cap sync` time and the
// placeholder fallback below gets baked into the APK (loads app.example.com →
// "Unable to load the web page"). Only sets vars not already in the
// environment, so an inline `SHELL_REMOTE_URL=… cap sync` still wins.
const envPath = resolve(__dirname, ".env");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1];
    const value = m[2].replace(/^["']|["']$/g, "");
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

// This shell has no local UI bundle — it loads the remote web app directly
// (Capacitor `server.url`), mirroring the desktop Electron shell's
// `loadURL(config.remoteUrl)`. `webDir` still must point at an existing
// (even if empty) directory or `cap sync` errors — see `dist/.gitkeep`.
const config: CapacitorConfig = {
  appId: "com.course.shell",
  appName: "Course",
  webDir: "dist",
  server: {
    // TODO: bake real per-deployment URL (S8). Env-overridable so a
    // localhost dev server can be pointed at for local smoke testing (S8).
    url: process.env.SHELL_REMOTE_URL ?? "https://app.example.com",
    // Required to allow cleartext http:// traffic for the localhost smoke
    // test above; the baked production URL is expected to be https.
    cleartext: true,
  },
};

export default config;
