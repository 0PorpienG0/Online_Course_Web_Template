import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";

// Single Prisma client for the app. Prisma 7 uses driver adapters, so we pass
// the Postgres connection string explicitly (pooled URL for runtime; see
// .env.example). Cached on globalThis to survive Next dev hot-reloads.
function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }
  // Cap the underlying node-postgres pool. DATABASE_URL is Supabase's
  // session-mode pooler (port 5432), which gives every client its own backend
  // and limits the whole project to pool_size 15. node-postgres defaults to
  // max: 10 and holds idle connections open, so a single leaked pool (dev
  // hot-reload) plus a seed/e2e run exhausts the budget → EMAXCONNSESSION.
  // Keep max small and release idle connections quickly.
  const adapter = new PrismaPg({
    connectionString,
    max: 3,
    idleTimeoutMillis: 10_000,
  });
  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as unknown as {
  prisma?: ReturnType<typeof createPrismaClient>;
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
