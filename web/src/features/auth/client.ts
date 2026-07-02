import { createAuthClient } from "better-auth/react";

// B1 — browser auth client. Talks to the /api/auth/* handler. Exposes
// signUp.email / signIn.email / signOut + the useSession hook for client
// components (login form, logout button, nav state). baseURL defaults to the
// current origin, which is correct for the single deployed app.
export const authClient = createAuthClient();

export const { signIn, signUp, signOut, useSession, changePassword } = authClient;
