import {createHash} from "node:crypto";
import {readFile, readdir, writeFile} from "node:fs/promises";
import {join, relative, resolve, sep} from "node:path";
import {fileURLToPath} from "node:url";

const templatePath = fileURLToPath(new URL("./service-worker.template.js", import.meta.url));
const pwaHead = [
  '<meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover">',
  '<link rel="manifest" href="/manifest.webmanifest">',
  '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-title" content="Ninja Scouter">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
  '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#fbfaf7">',
  '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#101827">',
  // Safari uses the document's solid background when it has to paint outside
  // the viewport. The gradient also covers the shell before React mounts.
  `<style id="scouter-pwa-background">
      html, body {
        margin: 0;
        color-scheme: light;
        background-color: #fbfaf7;
      }
      html {
        background-image: linear-gradient(135deg, #fbfaf7, #e8f1f0, #edf0fa, #f7e9e3);
      }
      body { background-color: transparent; }
      /* In standalone mode some iOS versions report a shorter percentage
         height than the full-screen viewport when the status bar overlays it. */
      @media (display-mode: standalone) {
        html, body, #root { min-height: 100lvh; }
      }
      @media (prefers-color-scheme: dark) {
        html, body {
          color-scheme: dark;
          background-color: #101827;
        }
        html {
          background-image: linear-gradient(135deg, #101827, #172033, #26343f, #2b2338);
        }
        body { background-color: transparent; }
      }
    </style>`,
].join("\n    ");

const hash = bytes => createHash("sha256").update(bytes).digest("hex");

async function files(directory) {
  const entries = await readdir(directory, {withFileTypes: true});
  const nested = await Promise.all(entries.map(entry =>
    entry.isDirectory() ? files(join(directory, entry.name)) : [join(directory, entry.name)]));
  return nested.flat();
}

export async function preparePwa(outputDir) {
  const dir = resolve(outputDir);
  const index = join(dir, "index.html");
  let html = await readFile(index, "utf8");
  if (!html.includes("</head>")) throw Error("Expo single-page export must contain index.html with a head");
  // Expo Router's default SPA export does not render app/+html.tsx. Replace
  // its default viewport rather than adding a second, conflicting meta tag.
  html = html.replace(/<!-- scouter-pwa:start -->[\s\S]*?<!-- scouter-pwa:end -->\s*/g, "");
  html = html.replace(/<meta\b(?=[^>]*\bname\s*=\s*["']viewport["'])[^>]*>\s*/gi, "");
  html = html.replace("</head>", `<!-- scouter-pwa:start -->\n    ${pwaHead}\n    <!-- scouter-pwa:end -->\n  </head>`);
  await writeFile(index, html);
  const required = ["manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
  for (const file of required) await readFile(join(dir, file));

  const assets = {};
  for (const file of (await files(dir)).sort()) {
    const name = relative(dir, file).split(sep).join("/");
    // Export metadata, source maps and the worker itself are not runtime assets.
    if (name === "sw.js" || name === "metadata.json" || name.endsWith(".map") || name.startsWith(".")) continue;
    if (name !== "index.html" && !/^(?:_expo\/|assets\/|icons\/|favicon\.ico$|manifest\.webmanifest$)/.test(name)) continue;
    const url = "/" + name.split("/").map(encodeURIComponent).join("/");
    assets[url] = hash(await readFile(file));
  }
  if (!Object.keys(assets).some(path => /\.(?:js|mjs)$/.test(path))) throw Error("No exported JavaScript bundle");
  const template = await readFile(templatePath, "utf8");
  const version = hash(JSON.stringify(assets) + template).slice(0, 20);
  const worker = template
    .replace('/* PWA_VERSION */ ""', JSON.stringify(version))
    .replace('/* PWA_ASSETS */ {}', JSON.stringify(assets, null, 2));
  await writeFile(join(dir, "sw.js"), worker);
  console.log(`PWA ${version}: ${Object.keys(assets).length} verified app-shell assets`);
  return {version, assets};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await preparePwa(process.argv[2] || "dist");
}
