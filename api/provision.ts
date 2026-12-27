import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { provision } from "./team";
const db = new PrismaClient();
const [code, name] = process.argv.slice(2);
provision(db, { code, name, pass: process.env.NEW_STORE_PASSWORD })
  .then(console.log)
  .catch(() => {
    console.error(
      "Confira código, nome e NEW_STORE_PASSWORD. O código deve ser único.",
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
