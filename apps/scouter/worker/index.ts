type Env = {
	ASSETS: {fetch(request: Request): Promise<Response>};
	FIREBASE_PROJECT_ID: string;
	FIREBASE_WEB_API_KEY?: string;
	TBA_API_KEY?: string;
	TBA_RATE_LIMITER: {limit(input: {key: string}): Promise<{success: boolean}>};
};

const TBA_ORIGIN = "https://www.thebluealliance.com/api/v3";
const API_PREFIX = "/api/tba";

function json(data: unknown, status = 200) {
	return Response.json(data, {status, headers: {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}});
}

export function isAllowedTbaPath(path: string) {
	// Only the two online event-creation lookups used by the app.
	return /^\/events\/(?:19|20)\d{2}\/simple$/.test(path) ||
		/^\/event\/(?:19|20)\d{2}[a-z0-9]{1,32}\/teams\/keys$/.test(path);
}

async function authorizeAdmin(token: string, env: Env, fetcher: typeof fetch): Promise<string | null> {
	const lookup = await fetcher(
		`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_WEB_API_KEY!)}`,
		{
			method: "POST", headers: {"Content-Type": "application/json"},
			body: JSON.stringify({idToken: token}), redirect: "error", signal: AbortSignal.timeout(10000),
		},
	);
	if (!lookup.ok) return null;
	const account = (await lookup.json()) as {users?: {localId?: string; disabled?: boolean}[]};
	const user = account.users?.[0];
	if (!user?.localId || user.disabled || user.localId.length > 128) return null;

	// Read the authenticated user's own profile through Firebase REST using
	// their ID token; no service account or privileged database credential.
	const profile = await fetcher(
		`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(env.FIREBASE_PROJECT_ID)}/databases/(default)/documents/users/${encodeURIComponent(user.localId)}`,
		{headers: {Authorization: `Bearer ${token}`}, redirect: "error", signal: AbortSignal.timeout(10000)},
	);
	if (!profile.ok) return null;
	const document = await profile.json() as {fields?: {type?: {stringValue?: string}}};
	return document.fields?.type?.stringValue === "app_admin" ? user.localId : null;
}

export async function handleTba(request: Request, env: Env, fetcher: typeof fetch = globalThis.fetch) {
	const url = new URL(request.url);
	const endpoint = url.pathname.slice(API_PREFIX.length);
	if (request.method !== "GET") return json({error: "Method not allowed"}, 405);
	if (url.search || !isAllowedTbaPath(endpoint)) return json({error: "Unknown TBA lookup"}, 404);
	const token = request.headers.get("Authorization")?.match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/)?.[1];
	if (!token) return json({error: "Sign in to look up events"}, 401);
	if (!env.TBA_API_KEY || !env.FIREBASE_WEB_API_KEY || env.FIREBASE_PROJECT_ID !== "scouting-app-3e18a") {
		return json({error: "Event lookup is not configured"}, 503);
	}

	try {
		// Rate-limit requests before contacting Auth, then per verified admin.
		const source = request.headers.get("CF-Connecting-IP") ?? "unknown";
		if (!(await env.TBA_RATE_LIMITER.limit({key: `ip:${source}`})).success) {
			return json({error: "Too many event lookups. Try again shortly."}, 429);
		}
		const uid = await authorizeAdmin(token, env, fetcher);
		if (!uid) return json({error: "App administrator access required"}, 403);
		if (!(await env.TBA_RATE_LIMITER.limit({key: `admin:${uid}`})).success) {
			return json({error: "Too many event lookups. Try again shortly."}, 429);
		}
		const upstream = await fetcher(TBA_ORIGIN + endpoint, {
			headers: {Accept: "application/json", "X-TBA-Auth-Key": env.TBA_API_KEY},
			redirect: "error", signal: AbortSignal.timeout(15000),
		});
		if (!upstream.ok) return json({error: "The Blue Alliance lookup failed"}, 502);
		return json(await upstream.json());
	} catch {
		// Never return upstream error bodies, headers, API keys or ID tokens.
		return json({error: "Event lookup temporarily unavailable"}, 503);
	}
}

export default {
	fetch(request: Request, env: Env): Promise<Response> {
		const path = new URL(request.url).pathname;
		if (path === API_PREFIX || path.startsWith(API_PREFIX + "/")) return handleTba(request, env);
		return env.ASSETS.fetch(request);
	},
};
