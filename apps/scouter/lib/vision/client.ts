export interface VisionMetric {
	version: number;
	title: string;
	scope: 'match' | 'event';
	data: Record<string, unknown> | null;
}
export interface VisionRobot {
	team_number: number;
	quality: Record<string, unknown>;
	metrics: Record<string, VisionMetric>;
}
export interface VisionMatch {
	schema_version: 1;
	event_key: string;
	match_key: string;
	year: number;
	comp_level: string;
	match_number: number;
	set_number: number;
	revision: string;
	generated_at: string;
	published_at: string;
	robots: VisionRobot[];
	details: {name: string; digest: string; bytes: number}[];
}
export interface VisionTeam {event_key: string; team_number: number; matches: VisionMatch[]}
export interface Snapshot {data: VisionTeam; savedAt: string; cached: boolean}
export interface Storage {
	getItem(key: string): Promise<string | null>;
	setItem(key: string, value: string): Promise<void>;
	removeItem(key: string): Promise<void>;
	getAllKeys(): Promise<readonly string[]>;
	multiRemove(keys: string[]): Promise<void>;
}
export interface Session {
	uid: string;
	getIdToken(forceRefresh?: boolean): Promise<string>;
}
export class VisionAccessError extends Error {}
export const cachePrefix = (uid: string) => `vision:v1:${encodeURIComponent(uid)}:`;
const cacheKey = (base: string, uid: string, event: string, team: number) =>
	`${cachePrefix(uid)}${encodeURIComponent(base)}:${event}:${team}`;

export async function clearVisionCache(storage: Storage, uid: string) {
	const keys = (await storage.getAllKeys()).filter(key => key.startsWith(cachePrefix(uid)));
	if (keys.length) await storage.multiRemove(keys);
}

function valid(data: VisionTeam, event: string, team: number): boolean {
	return data?.event_key === event && data.team_number === team && Array.isArray(data.matches) &&
		data.matches.every(match => match.schema_version === 1 && match.event_key === event &&
			match.match_key.startsWith(event + '_') && Array.isArray(match.robots) &&
			match.robots.length === 1 && match.robots[0]?.team_number === team);
}
export async function cachedVisionTeam(storage: Storage, base: string, uid: string, event: string, team: number): Promise<Snapshot | null> {
	const key = cacheKey(base, uid, event, team);
	try {
		const raw = await storage.getItem(key);
		if (!raw) return null;
		const saved = JSON.parse(raw) as Snapshot;
		if (!valid(saved.data, event, team) || !Number.isFinite(Date.parse(saved.savedAt))) throw new Error('Invalid cache');
		return {...saved, cached: true};
	} catch {
		await storage.removeItem(key).catch(() => {});
		return null;
	}
}

export async function authorizedFetch(base: string, path: string, session: Session, fetcher: typeof fetch = fetch, init: RequestInit = {}) {
	if (!/^https:\/\//.test(base) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) throw new Error('Vision analysis unavailable');
	const call = async (refresh: boolean) => fetcher(base.replace(/\/$/, '') + path, {
		...init, headers: {...init.headers, Authorization: `Bearer ${await session.getIdToken(refresh)}`},
		signal: AbortSignal.timeout(12000), redirect: 'error',
	});
	let response = await call(false);
	if (response.status === 401) response = await call(true);
	if (response.status === 401 || response.status === 403) throw new VisionAccessError('Vision access requires administrator approval.');
	if (!response.ok) throw new Error('Vision analysis is temporarily unavailable.');
	return response;
}

export async function loadVisionTeam(options: {
	base: string; event: string; team: number; session: Session; storage: Storage;
	fetcher?: typeof fetch; active?: () => boolean;
}): Promise<Snapshot> {
	const {base, event, team, session, storage} = options;
	try {
		const data: VisionTeam = {event_key: event, team_number: team, matches: []};
		const cursors = new Set<string>();
		let cursor: string | null = null;
		do {
			const response = await authorizedFetch(base, `/v1/events/${encodeURIComponent(event)}/robots/${team}${cursor ? '?cursor=' + encodeURIComponent(cursor) : ''}`, session, options.fetcher);
			const page = await response.json() as VisionTeam & {next_cursor?: string | null};
			if (!valid(page, event, team)) throw new Error('Invalid vision response');
			data.matches.push(...page.matches);
			cursor = page.next_cursor || null;
			if (cursor) {
				if (!cursor.startsWith(event + '_') || cursors.has(cursor) || cursors.size >= 100) throw new Error('Invalid vision pagination');
				cursors.add(cursor);
			}
		} while (cursor);
		if (options.active && !options.active()) throw new VisionAccessError('Session changed');
		const result: Snapshot = {data, savedAt: new Date().toISOString(), cached: false};
		await storage.setItem(cacheKey(base, session.uid, event, team), JSON.stringify(result)).catch(() => {});
		return result;
	} catch (error) {
		if (error instanceof VisionAccessError) {
			await clearVisionCache(storage, session.uid).catch(() => {});
			throw error;
		}
		if (options.active && !options.active()) throw error;
		const cached = await cachedVisionTeam(storage, base, session.uid, event, team);
		if (cached) return cached;
		throw error;
	}
}

export function fuelPoints(match: VisionMatch, field: 'auto_points' | 'teleop_points' | 'total_points'): number | null {
	const robot = match.robots[0];
	const metric = robot?.metrics.shooting_passing;
	const value = metric?.data?.[field];
	return !robot?.quality.attribution_invalidated && metric?.scope === 'match' && metric.version === 3 &&
		typeof value === 'number' && Number.isFinite(value) ? value : null;
}
export function mean(values: (number | null)[]): number | null {
	const numbers = values.filter((value): value is number => value !== null && Number.isFinite(value));
	return numbers.length ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : null;
}
