import { connection } from "../lib/server/db.ts";
import { migrate } from "../lib/server/migrations.ts";
const pool = connection(process.env.MERCHANT_DATABASE_URL ?? "");
try {
  console.log("Skema operasional", await migrate(pool));
} finally {
  await pool.end();
}
