import {describe, expect, test} from "bun:test";
import {handleTba, isAllowedTbaPath} from "../apps/scouter/worker/index";
import {CLIENT_ENV_NAMES, PRODUCTION_FIREBASE_PROJECT, validateProductionEnvironment} from "../apps/scouter/scripts/export-pwa-production.mjs";

const url = "https://scouting.example/api/tba/events/2026/simple";
const env = {
	ASSETS: {fetch: async () => Response.json({})},
	FIREBASE_PROJECT_ID: PRODUCTION_FIREBASE_PROJECT,
	FIREBASE_WEB_API_KEY: "fake-firebase-web-key",
	TBA_API_KEY: "fake-server-key",
	TBA_RATE_LIMITER: {limit: async () => ({success: true})},
};
const signedIn = () => new Request(url, {headers: {Authorization: "Bearer synthetic-token"}});

function backend(role = "app_admin", authorized = true) {
	const calls: {url: string; init?: RequestInit}[] = [];
	const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
		const requested = String(input);
		calls.push({url: requested, init});
		if (requested.startsWith("https://identitytoolkit.googleapis.com/")) {
			return authorized ? Response.json({users: [{localId: "synthetic-user"}]}) : Response.json({}, {status: 401});
		}
		if (requested.startsWith("https://firestore.googleapis.com/")) {
			return Response.json({fields: {type: {stringValue: role}}});
		}
		return Response.json([{key: "2026example"}]);
	}) as typeof fetch;
	return {fetcher, calls};
}

describe("server-only TBA event lookup", () => {
	test("unauthenticated and unsupported requests do not reach any upstream", async () => {
		const {fetcher, calls} = backend();
		expect((await handleTba(new Request(url), env, fetcher)).status).toBe(401);
		expect((await handleTba(new Request(url, {method: "POST"}), env, fetcher)).status).toBe(405);
		expect((await handleTba(new Request("https://scouting.example/api/tba/unknown"), env, fetcher)).status).toBe(404);
		expect(calls).toHaveLength(0);
		expect(isAllowedTbaPath("/event/2026isde1/teams/keys")).toBe(true);
	});
	test("invalid Firebase session is rejected by the authority before role lookup", async () => {
		const {fetcher, calls} = backend("app_admin", false);
		expect((await handleTba(signedIn(), env, fetcher)).status).toBe(403);
		expect(calls).toHaveLength(1);
	});
	test("ordinary scouter and team admin cannot consume the server API key", async () => {
		for (const role of ["scouter", "team_admin"]) {
			const {fetcher, calls} = backend(role);
			expect((await handleTba(signedIn(), env, fetcher)).status).toBe(403);
			expect(calls).toHaveLength(2);
		}
	});
	test("authorized lookup sends credential only to TBA and returns non-cacheable data", async () => {
		const {fetcher, calls} = backend();
		const res = await handleTba(signedIn(), env, fetcher);
		expect(res.status).toBe(200);
		expect(res.headers.get("cache-control")).toBe("no-store");
		expect(await res.json()).toEqual([{key: "2026example"}]);
		expect(calls).toHaveLength(3);
		expect(calls[2]?.url).toBe("https://www.thebluealliance.com/api/v3/events/2026/simple");
		expect(new Headers(calls[2]?.init?.headers).get("X-TBA-Auth-Key")).toBe(env.TBA_API_KEY);
		expect(new Headers(calls[2]?.init?.headers).has("Authorization")).toBe(false);
		expect(calls[2]?.init?.redirect).toBe("error");
	});
	test("rate limited lookup does not contact upstream and a missing key fails closed", async () => {
		const {fetcher, calls} = backend();
		const limited = {...env, TBA_RATE_LIMITER: {limit: async () => ({success: false})}};
		expect((await handleTba(signedIn(), limited, fetcher)).status).toBe(429);
		expect((await handleTba(signedIn(), {...env, TBA_API_KEY: undefined}, fetcher)).status).toBe(503);
		expect(calls).toHaveLength(0);
	});
});

describe("production PWA configuration", () => {
	const valid = Object.fromEntries(CLIENT_ENV_NAMES.map(name => [name, "synthetic-value"]));
	valid.EXPO_PUBLIC_FIREBASE_PROJECT_ID = PRODUCTION_FIREBASE_PROJECT;
	valid.EXPO_PUBLIC_FIREBASE_APP_ID = "1:123:web:synthetic";
	test("accepts existing Firebase web client configuration", () => {
		expect(() => validateProductionEnvironment(valid)).not.toThrow();
		expect(CLIENT_ENV_NAMES).not.toContain("EXPO_PUBLIC_TBA_API_KEY");
	});
	test("rejects missing client fields and wrong project", () => {
		expect(() => validateProductionEnvironment({...valid, EXPO_PUBLIC_FIREBASE_API_KEY: ""})).toThrow("Missing");
		expect(() => validateProductionEnvironment({...valid, EXPO_PUBLIC_FIREBASE_PROJECT_ID: "demo"})).toThrow("existing scouting Firebase project");
	});
	test("rejects emulator flags and native Firebase app ids", () => {
		expect(() => validateProductionEnvironment({...valid, EXPO_PUBLIC_USE_FIREBASE_EMULATORS: "true"})).toThrow("emulators");
		expect(() => validateProductionEnvironment({...valid, EXPO_PUBLIC_FIREBASE_APP_ID: "1:123:android:test"})).toThrow("web client");
	});
});
