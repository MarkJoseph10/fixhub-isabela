import { Product } from "../models/Product.js";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { sampleProducts } from "../data/sampleProducts.js";
import { getOrCreateStoreSettings } from "./storeSettingsService.js";

// The only admin this app ever creates automatically comes from the
// ADMIN_EMAIL / ADMIN_PASSWORD env vars. There is no sample/demo admin
// account in code: a known admin password must never exist.
function getSeedAdmin() {
  if (env.adminEmail && env.adminPassword) {
    return {
      name: env.adminName || "Store Admin",
      email: env.adminEmail,
      password: env.adminPassword,
      role: "admin"
    };
  }
  return null;
}

export async function ensureSeedData() {
  const [userCount, productCount] = await Promise.all([
    User.countDocuments(),
    Product.countDocuments()
  ]);

  if (!userCount) {
    const admin = getSeedAdmin();
    if (admin) {
      await User.create(admin);
      console.log("Seeded admin user from ADMIN_EMAIL/ADMIN_PASSWORD env vars.");
    } else {
      console.warn(
        "No users exist and ADMIN_EMAIL/ADMIN_PASSWORD are not set; skipping admin seed. Set those env vars and restart to create the admin account."
      );
    }
  }

  // Fake sample products never seed in production, and only seed in
  // development when explicitly opted in with SEED_SAMPLE_DATA=true.
  if (!productCount && env.seedSampleData) {
    await Product.insertMany(sampleProducts);
    console.log("Seeded sample products (SEED_SAMPLE_DATA=true, non-production).");
  }

  await getOrCreateStoreSettings();
}
