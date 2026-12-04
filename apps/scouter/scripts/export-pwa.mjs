import {spawnSync} from "node:child_process";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {preparePwa} from "./prepare-pwa.mjs";

const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
let outputDir = "dist";
const remaining = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--output-dir") {
    outputDir = args[++i];
    if (!outputDir) throw new Error("Missing --output-dir argument");
  } else if (args[i].startsWith("--output-dir=")) {
    outputDir = args[i].slice("--output-dir=".length);
  } else {
    remaining.push(args[i]);
  }
}
const result = spawnSync(process.execPath, [
  require.resolve("expo/bin/cli"), "export", "--platform", "web", "--output-dir", resolve(outputDir), ...remaining,
], {stdio: "inherit", env: {...process.env, IS_WEB: "true"}});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status || 1);
await preparePwa(outputDir);
