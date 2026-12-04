import {describe, expect, test} from "bun:test";
import {createHash, webcrypto} from "node:crypto";
import {mkdtemp, mkdir, readFile, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {runInNewContext} from "node:vm";
import {preparePwa} from "../apps/scouter/scripts/prepare-pwa.mjs";

const origin = "https://scouter.example";
const index = '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" /></head><body>Scouter</body></html>';
const font = "/assets/@expo/font.ttf";
const canonicalFont = "/assets/%40expo/font.ttf";
const asset = "/_expo/static/js/web/entry.js";
const sha = (content: string) => createHash("sha256").update(content).digest("hex");

async function fixture() {
	const dir = await mkdtemp(join(tmpdir(), "scouter-pwa-test-"));
	await mkdir(join(dir, "assets/@expo"), {recursive: true});
	await mkdir(join(dir, "_expo/static/js/web"), {recursive: true});
	await mkdir(join(dir, "icons"), {recursive: true});
	await writeFile(join(dir, "index.html"), index);
	await writeFile(join(dir, asset.slice(1)), "app");
	await writeFile(join(dir, font.slice(1)), "fake font");
	await writeFile(join(dir, "manifest.webmanifest"), "{}");
	for (const name of ["icon-192.png", "icon-512.png", "apple-touch-icon.png"]) await writeFile(join(dir, "icons", name), "icon");
	return dir;
}

function runWorker(source: string, responses: Map<string, string>, initial = new Map<string, Map<string, Response>>()) {
	const handlers = new Map<string, (event: any) => void>();
	const storage = initial;
	let claimed = false;
	const abs = (input: Request | string) => new URL(typeof input === "string" ? input : input.url, origin).href;
	const cacheApi = {
		open: async (key: string) => {
			if (!storage.has(key)) storage.set(key, new Map());
			const cache = storage.get(key)!;
			return {
				put: async (path: string, response: Response) => { cache.set(abs(path), response.clone()); },
				match: async (path: string) => cache.get(abs(path))?.clone(),
				keys: async () => [...cache.keys()].map(url => new Request(url)),
			};
		},
		keys: async () => [...storage.keys()],
		delete: async (key: string) => storage.delete(key),
	};
	class LocalRequest extends Request {
		constructor(url: string, init?: RequestInit) { super(abs(url), init); }
	}
	let network = true;
	const networkCalls: string[] = [];
	runInNewContext(source, {
		self: {
			location: {origin},
			clients: {claim: () => { claimed = true; }},
			addEventListener: (name: string, handler: (event: any) => void) => handlers.set(name, handler),
		},
		caches: cacheApi,
		crypto: webcrypto,
		URL, Request: LocalRequest, Response,
		fetch: async (request: Request) => {
			if (!network) throw new Error("offline");
			networkCalls.push(request.url);
			const content = responses.get(new URL(request.url).pathname);
			return new Response(content ?? "not found", {status: content === undefined ? 404 : 200});
		},
	});
	const life = async (name: string) => {
		let promise: Promise<unknown> | undefined;
		handlers.get(name)!({waitUntil: (work: Promise<unknown>) => { promise = work; }});
		return promise;
	};
	const request = async (url: string, mode = "cors", method = "GET") => {
		let response: Promise<Response> | undefined;
		handlers.get("fetch")!({
			request: {url: new URL(url, origin).href, mode, method},
			respondWith: (work: Promise<Response>) => { response = work; },
		});
		return response;
	};
	return {life, request, storage, networkCalls, disconnect: () => { network = false; }, claimed: () => claimed};
}

describe("PWA export and offline app shell", () => {
	test("exports an installable, deterministic versioned shell", async () => {
		const dir = await fixture();
		try {
			const first = await preparePwa(dir);
			const html = await readFile(join(dir, "index.html"), "utf8");
			expect(html).toContain('rel="manifest"');
			// The SPA export ignores +html.tsx; the shipped shell must use the
			// full viewport and paint both light and dark system safe areas.
			expect(html.match(/name="viewport"/g)).toHaveLength(1);
			expect(html).toContain("viewport-fit=cover");
			expect(html).toContain('name="apple-mobile-web-app-status-bar-style" content="black-translucent"');
			expect(html).toContain('media="(prefers-color-scheme: light)" content="#fbfaf7"');
			expect(html).toContain('media="(prefers-color-scheme: dark)" content="#101827"');
			expect(html).toContain("background-color: #fbfaf7");
			expect(html).toContain("background-color: #101827");
			expect(html).toContain("@media (display-mode: standalone)");
			expect(html).toContain("html, body, #root { min-height: 100lvh; }");
			expect(first.assets[canonicalFont]).toBe(sha("fake font"));
			expect(first.assets["/index.html"]).toBe(sha(html));
			expect((await preparePwa(dir)).version).toBe(first.version);
			await writeFile(join(dir, asset.slice(1)), "new app");
			expect((await preparePwa(dir)).version).not.toBe(first.version);
		} finally { await rm(dir, {recursive: true, force: true}); }
	});

	test("serves offline deep links, JS, scoped fonts and queries; never intercepts API or writes", async () => {
		const dir = await fixture();
		try {
			const {assets, version} = await preparePwa(dir);
			const responses = new Map<string, string>();
			for (const path of Object.keys(assets)) responses.set(path, await readFile(join(dir, decodeURIComponent(path)), "utf8"));
			const worker = runWorker(await readFile(join(dir, "sw.js"), "utf8"), responses);
			await worker.life("install");
			expect(worker.storage.get("ninja-scouter-pwa:" + version)?.size).toBe(Object.keys(assets).length);
			await worker.life("activate");
			expect(worker.claimed()).toBe(true);
			worker.disconnect();
			expect(await (await worker.request("/scouter/event/game/6", "navigate"))?.text()).toContain("Scouter");
			expect(await (await worker.request(asset))?.text()).toBe("app");
			expect(await (await worker.request(font + "?v=1"))?.text()).toBe("fake font");
			expect(await worker.request("/api/schedule")).toBeUndefined();
			expect(await worker.request("/index.html", "cors", "POST")).toBeUndefined();
			expect(await worker.request("https://firestore.googleapis.com/test")).toBeUndefined();
		} finally { await rm(dir, {recursive: true, force: true}); }
	});

	test("incomplete or corrupted install preserves the old cache and never activates", async () => {
		const dir = await fixture();
		try {
			const {assets, version} = await preparePwa(dir);
			const responses = new Map<string, string>();
			for (const path of Object.keys(assets)) responses.set(path, await readFile(join(dir, decodeURIComponent(path)), "utf8"));
			responses.set(asset, index); // a broken hosting rewrite, even with HTTP 200
			const old = new Map([["ninja-scouter-pwa:previous", new Map<string, Response>()]]);
			const worker = runWorker(await readFile(join(dir, "sw.js"), "utf8"), responses, old);
			await expect(worker.life("install")).rejects.toThrow("Unexpected asset content");
			expect(worker.storage.has("ninja-scouter-pwa:previous")).toBe(true);
			expect(worker.storage.has("ninja-scouter-pwa:" + version)).toBe(false);
			expect(worker.claimed()).toBe(false);
		} finally { await rm(dir, {recursive: true, force: true}); }
	});
});
