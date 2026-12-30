import { connectDB } from "../config/db.js";
import { env } from "../config/env.js";
import { Product } from "../models/Product.js";
import { StoreSettings } from "../models/StoreSettings.js";
import { User } from "../models/User.js";
import { sampleProducts } from "./sampleProducts.js";
import { getOrCreateStoreSettings } from "../services/storeSettingsService.js";

// Destructive local-development seed: it deletes ALL products, users, and
// store settings. It refuses to run in production and refuses to run
// without an explicit confirmation env var, so it can never wipe a live
// database by accident.
const CONFIRM_VALUE = "DELETE_ALL_LOCAL_DATA";

async function runSeed() {
  if (env.isProduction) {
    console.error("Refusing to run the destructive seed script in production.");
    process.exit(1);
  }

  if (process.env.SEED_CONFIRM !== CONFIRM_VALUE) {
    console.error(
      `Refusing to seed: this deletes all products, users, and store settings. ` +
        `Re-run with SEED_CONFIRM=${CONFIRM_VALUE} only against a local development database.`
    );
    process.exit(1);
  }

  await connectDB(env.databaseUrl, env.databaseSchema);

  await Promise.all([Product.deleteMany(), User.deleteMany(), StoreSettings.deleteMany()]);

  if (env.adminEmail && env.adminPassword) {
    await User.create({
      name: env.adminName || "Store Admin",
      email: env.adminEmail,
      password: env.adminPassword,
      role: "admin"
    });
    console.log("Seeded admin user from ADMIN_EMAIL/ADMIN_PASSWORD env vars.");
  } else {
    console.warn("ADMIN_EMAIL/ADMIN_PASSWORD not set; no admin user seeded.");
  }

  await Product.insertMany(sampleProducts);
  await getOrCreateStoreSettings();

  console.log("Seed completed");
  process.exit(0);
}

runSeed();
