import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";

// E2E DB CLI, run via `tsx` from the Playwright helper (e2e/db.ts). It lives in
// its own process because the generated Prisma client is CommonJS and Playwright's
// ESM test loader can't import it — tsx (which the seed also uses) can. Commands:
//   reset  <email>             delete the user + cascade (fresh-signup baseline)
//   enroll <email> <courseId>  grant an active, uncapped enrollment
const [, , cmd, ...args] = process.argv;

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  if (cmd === "reset") {
    await prisma.user.deleteMany({ where: { email: args[0] } });
    return;
  }
  if (cmd === "enroll") {
    const [email, courseId] = args;
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) throw new Error(`enroll: no user for ${email} (sign up first)`);
    await prisma.enrollment.upsert({
      where: { userId_courseId: { userId: user.id, courseId } },
      update: { watchCapSeconds: null, expiresAt: null, watchSecondsUsed: 0 },
      create: { userId: user.id, courseId, watchCapSeconds: null },
    });
    return;
  }
  throw new Error(`unknown command: ${cmd}`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
