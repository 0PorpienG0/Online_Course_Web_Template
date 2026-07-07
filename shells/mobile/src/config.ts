/**
 * S8 "baked config" module.
 *
 * These values are baked at build time for a given deployment. Overridable
 * via environment variables only where noted (e.g. for local smoke tests
 * pointing at localhost).
 */

// NOTE: shell version is kept in sync with package.json "version" by hand.
// (Importing package.json directly would pull it outside tsconfig's
// rootDir="src", so it is hardcoded here instead — keep in sync manually.)
const SHELL_VERSION = "1.0.0";

export interface ShellConfig {
  /** The web app URL this shell loads via Capacitor's remote `server.url`. */
  readonly remoteUrl: string;
  /** HMAC secret used to sign injected headers on gated API requests. */
  readonly shellSecret: string;
  /** Platform identifier sent in the signed header payload. */
  readonly platform: "android";
  /** Shell version sent in the signed header payload. */
  readonly version: string;
  /** The only two endpoints that get signed headers injected (SB4). */
  readonly gatedPaths: readonly string[];
}

export const config: ShellConfig = {
  // TODO: bake real per-deployment URL (S8)
  remoteUrl: process.env.SHELL_REMOTE_URL ?? "https://app.example.com",

  // SB3: build-time-baked static secret, no rotation; extractable by design (soft v1).
  shellSecret: process.env.ATTEST_SHELL_SECRET ?? "dev-shell-secret-REPLACE-AT-BUILD",

  platform: "android",

  version: SHELL_VERSION,

  // SB4: headers are injected on only these two endpoints — mint and heartbeat.
  gatedPaths: ["/api/video-protect/mint", "/api/video-protect/heartbeat"],
};

export default config;
