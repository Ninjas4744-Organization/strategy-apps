import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {get as httpGet} from "node:http";
import {get as httpsGet} from "node:https";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

export function readShellManifest(worker) {
  const matched = worker.match(/const ASSETS = (\{[\s\S]*?\});/);
  if (!matched) throw Error("Missing PWA asset manifest");
  const assets = JSON.parse(matched[1]);
  if (!assets["/index.html"] || !assets["/manifest.webmanifest"] || !Object.keys(assets).some(path => path.endsWith(".js"))) {
    throw Error("Incomplete PWA asset manifest");
  }
  return assets;
}

function request(url, navigation = false) {
  return new Promise((resolve, reject) => {
    const get = url.protocol === "https:" ? httpsGet : httpGet;
    const req = get(url, {headers: {
      "Cache-Control": "no-cache",
      "Accept-Encoding": "identity",
      "Accept": navigation ? "text/html" : "*/*",
      "Sec-Fetch-Mode": navigation ? "navigate" : "same-origin",
    }}, response => {
      const chunks = [];
      response.on("data", chunk => chunks.push(chunk));
      response.on("end", () => resolve({status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks)}));
      response.on("error", reject);
    });
    req.setTimeout(20000, () => req.destroy(Error("PWA deployment request timed out")));
    req.on("error", reject);
  });
}

export async function verifyDeployment(origin, outputDir = "dist") {
  const url = new URL(origin);
  if (url.pathname !== "/" || url.search || url.hash || !["https:", "http:"].includes(url.protocol)) throw Error("Use an origin URL");
  if (url.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(url.hostname)) throw Error("Use HTTPS for a remote PWA");
  const localWorker = await readFile(resolve(outputDir, "sw.js"), "utf8");
  const assets = readShellManifest(localWorker);
  const fetchPath = (path, navigate = false) => request(new URL(path, url), navigate);
  const verifyAsset = async ([path, hash]) => {
    const res = await fetchPath(path);
    if (res.status !== 200 || sha256(res.body) !== hash) throw Error(`Hosted asset mismatch: ${path} (HTTP ${res.status})`);
  };
  const worker = await fetchPath("/sw.js");
  if (worker.status !== 200 || sha256(worker.body) !== sha256(localWorker)) throw Error("Hosted service worker does not match this build");
  if (!/javascript/i.test(worker.headers["content-type"] ?? "")) throw Error("Incorrect service worker MIME type");
  const cacheControl = worker.headers["cache-control"] ?? "";
  if (!/(?:no-cache|no-store|max-age=0(?:,|$))/i.test(cacheControl) || /immutable/i.test(cacheControl)) throw Error("Service worker must revalidate");
  // Browser navigation requests must resolve dynamic Expo Router routes to the same SPA shell.
  for (const path of ["/", "/scouter/verification-event/game/6"]) {
    const res = await fetchPath(path, true);
    if (res.status !== 200 || sha256(res.body) !== assets["/index.html"]) throw Error(`SPA navigation mismatch: ${path}`);
  }
  const api = await fetchPath("/api/tba/events/2026/simple");
  if (api.status !== 401 || !/no-store/i.test(api.headers["cache-control"] ?? "")) throw Error("Server-only event lookup must require authentication");
  const entries = Object.entries(assets);
  for (let i = 0; i < entries.length; i += 4) await Promise.all(entries.slice(i, i + 4).map(verifyAsset));
  console.log(`Verified deployed PWA: ${url.origin} (service worker, SPA routing, ${entries.length} exact offline assets)`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [origin = "https://scouting.davinci4744.com", dir = "dist"] = process.argv.slice(2);
  // The first custom-domain deployment can briefly wait for DNS/TLS.
  for (let attempt = 1; ; attempt++) {
    try {
      await verifyDeployment(origin, dir);
      break;
    } catch (error) {
      if (attempt >= 6) throw error;
      console.warn(`Deployment verification attempt ${attempt}: ${error.message}; retrying…`);
      await new Promise(resolve => setTimeout(resolve, 10000));
    }
  }
}
