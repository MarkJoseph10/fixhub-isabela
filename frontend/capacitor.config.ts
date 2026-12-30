import { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.fixhub.app",
  appName: "FixHub",
  webDir: "dist",
  bundledWebRuntime: false,
  android: {
    backgroundColor: "#070B1F",
    allowMixedContent: false
  }
};

export default config;
