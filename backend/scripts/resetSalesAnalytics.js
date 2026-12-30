import dotenv from "dotenv";

import { closeDB, connectDB } from "../src/config/db.js";
import { env } from "../src/config/env.js";
import { resetSalesAnalytics } from "../src/services/analyticsService.js";

dotenv.config();

async function run() {
  await connectDB(env.databaseUrl, env.databaseSchema);
  const result = await resetSalesAnalytics();
  console.log(`Sales analytics reset. Fresh tracking starts at ${result.resetAt.toISOString()}.`);
}

run()
  .catch((error) => {
    console.error("Failed to reset sales analytics:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDB();
  });
