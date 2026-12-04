import {createServer} from "node:http";
import {createReadStream} from "node:fs";
import {stat} from "node:fs/promises";
import {resolve, extname, sep} from "node:path";

const root = resolve(process.argv[2] || "dist");
const port = Number(process.argv[3] || 8080);
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};
createServer(async (req, res) => {
  try {
    if (!["GET", "HEAD"].includes(req.method)) { res.writeHead(405).end(); return; }
    const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    let filename = resolve(root, "." + path);
    if (filename !== root && !filename.startsWith(root + sep)) { res.writeHead(403).end(); return; }
    let file = await stat(filename).catch(() => null);
    if (!file?.isFile()) {
      // Expo Router uses one index.html for client-side route navigations.
      if (extname(path) || path.startsWith("/_expo/") || path.startsWith("/assets/") || path.startsWith("/icons/")) {
        res.writeHead(404).end(); return;
      }
      filename = resolve(root, "index.html");
      file = await stat(filename);
    }
    res.writeHead(200, {
      "Content-Type": mime[extname(filename)] ?? "application/octet-stream",
      "Content-Length": file.size,
      "Cache-Control": filename.includes(sep + "_expo" + sep) || filename.includes(sep + "assets" + sep)
        ? "public, max-age=31536000, immutable" : "no-cache",
      "X-Content-Type-Options": "nosniff",
    });
    if (req.method === "HEAD") res.end();
    else createReadStream(filename).pipe(res);
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
}).listen(port, "127.0.0.1", () => console.log(`Scouter PWA preview: http://127.0.0.1:${port}`));
