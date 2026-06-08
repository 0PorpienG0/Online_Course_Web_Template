import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "@/features/auth/auth";

// B1 — Better Auth's catch-all endpoint. Serves signup / login / logout / get-
// session under /api/auth/*. The client (shared/auth/client.ts) and the server
// sessionGuard both speak to this.
export const { GET, POST } = toNextJsHandler(auth);
