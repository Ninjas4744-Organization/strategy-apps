export const PRODUCTION_FIREBASE_PROJECT = "scouting-app-3e18a";
export const CLIENT_ENV_NAMES = [
  "EXPO_PUBLIC_FIREBASE_API_KEY",
  "EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN",
  "EXPO_PUBLIC_FIREBASE_PROJECT_ID",
  "EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET",
  "EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
  "EXPO_PUBLIC_FIREBASE_APP_ID",
  "EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID",
];

// Do not allow a deployed app to accidentally use local emulators or a
// different database. These are client config values, not service credentials.
export function validateProductionEnvironment(env) {
  const required = CLIENT_ENV_NAMES.filter(name => name !== "EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID");
  const missing = required.filter(name => !env[name]?.trim());
  if (missing.length) throw Error("Missing Scouter production build variables: " + missing.join(", "));
  if (env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS && env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS !== "false" ||
      env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST ||
      env.EXPO_PUBLIC_FIRESTORE_EMULATOR_PORT ||
      env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_PORT) {
    throw Error("Production PWA cannot use Firebase emulators.");
  }
  if (env.EXPO_PUBLIC_FIREBASE_PROJECT_ID !== PRODUCTION_FIREBASE_PROJECT) {
    throw Error("Production PWA must use the existing scouting Firebase project.");
  }
  if (!env.EXPO_PUBLIC_FIREBASE_APP_ID.includes(":web:") || env.EXPO_PUBLIC_FIREBASE_API_KEY === "demo-key") {
    throw Error("Use the existing Firebase web client configuration, not a native or demo app.");
  }
}

import {resolve, join} from "node:path";
import {readFile, readdir} from "node:fs/promises";
import {fileURLToPath} from "node:url";
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // The legacy native environment may contain this client-prefixed TBA key.
  // Strip it before bundling and check that no prior cached transform leaks it.
  const forbiddenTbaKey = process.env.EXPO_PUBLIC_TBA_API_KEY;
  delete process.env.EXPO_PUBLIC_TBA_API_KEY;
  validateProductionEnvironment(process.env);
  // Use only the explicitly supplied, validated environment, never a developer's
  // local .env override. Expo inlines these EXPO_PUBLIC values in the JS bundle.
  process.env.EXPO_NO_DOTENV = "1";
  process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS = "false";
  if (!process.argv.includes("--clear") && !process.argv.includes("-c")) process.argv.push("--clear");
  await import("./export-pwa.mjs");
  const args = process.argv.slice(2);
  const output = args.includes("--output-dir") ? args[args.indexOf("--output-dir") + 1] :
    args.find(arg => arg.startsWith("--output-dir="))?.slice("--output-dir=".length) || "dist";
  const jsDir = resolve(output, "_expo/static/js/web");
  const bundle = (await Promise.all((await readdir(jsDir)).filter(name => name.endsWith(".js")).map(name => readFile(join(jsDir, name), "utf8")))).join("\n");
  for (const name of ["EXPO_PUBLIC_FIREBASE_API_KEY", "EXPO_PUBLIC_FIREBASE_PROJECT_ID", "EXPO_PUBLIC_FIREBASE_APP_ID"]) {
    if (!bundle.includes(process.env[name])) throw Error("Production bundle is missing the validated " + name);
  }
  if (forbiddenTbaKey && bundle.includes(forbiddenTbaKey)) throw Error("TBA credential must not be included in the production client bundle");
  if (bundle.includes("demo-scouter-pwa-audit") || bundle.includes("demo-scouter-native-audit")) throw Error("Production bundle contains a test Firebase project");
  console.log("Verified production Firebase configuration in exported bundle; TBA is server-only.");
}
