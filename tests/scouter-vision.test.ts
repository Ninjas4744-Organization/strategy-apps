import {describe, expect, test} from 'bun:test';
import {authorizedFetch, cachedVisionTeam, clearVisionCache, fuelPoints, loadVisionTeam, mean, VisionAccessError} from '../apps/scouter/lib/vision/client';
import type {Storage, VisionTeam} from '../apps/scouter/lib/vision/client';
import {humanFuel} from '../apps/scouter/lib/vision/comparison';

class MemoryStorage implements Storage {
	values = new Map<string, string>();
	async getItem(key: string) { return this.values.get(key) || null; }
	async setItem(key: string, value: string) { this.values.set(key, value); }
	async removeItem(key: string) { this.values.delete(key); }
	async getAllKeys() { return [...this.values.keys()]; }
	async multiRemove(keys: string[]) { keys.forEach(key => this.values.delete(key)); }
}
const base = 'https://vision.example';
const session = {uid: 'approved-user', getIdToken: async () => 'token'};
const data: VisionTeam = {event_key: '2026test', team_number: 4744, matches: [{
	schema_version: 1, event_key: '2026test', match_key: '2026test_qm1', year: 2026, comp_level: 'qm',
	match_number: 1, set_number: 1, revision: 'a'.repeat(64), generated_at: '2026-12-12T00:00:00Z', published_at: '2026-12-12T00:00:00Z', details: [],
	robots: [{team_number: 4744, quality: {}, metrics: {shooting_passing: {version: 3, title: 'Fuel', scope: 'match', data: {auto_points: 5, teleop_points: 20, total_points: 25}}}}],
}]};
const success = (async () => Response.json(data)) as typeof fetch;
describe('private vision client', () => {
	test('loads, caches and falls back to the same user/event/team when offline', async () => {
		const storage = new MemoryStorage();
		const options = {base, event: '2026test', team: 4744, session, storage};
		expect((await loadVisionTeam({...options, fetcher: success})).cached).toBe(false);
		const offline = (async () => { throw new TypeError('offline'); }) as typeof fetch;
		const saved = await loadVisionTeam({...options, fetcher: offline});
		expect(saved.cached).toBe(true);
		expect(saved.data.matches[0]?.robots[0]?.team_number).toBe(4744);
		expect(await cachedVisionTeam(storage, base, 'another-user', '2026test', 4744)).toBeNull();
		expect(await cachedVisionTeam(storage, base, session.uid, '2026other', 4744)).toBeNull();
	});
	test('follows pagination before replacing the offline snapshot', async () => {
		const storage = new MemoryStorage();
		let count = 0;
		const fetcher = (async (url) => {
			count++;
			if (count === 1) return Response.json({...data, next_cursor: '2026test_qm1'});
			expect(String(url)).toContain('?cursor=2026test_qm1');
			return Response.json({...data, matches: [{...data.matches[0], match_key: '2026test_qm2', match_number: 2}], next_cursor: null});
		}) as typeof fetch;
		const snapshot = await loadVisionTeam({base, event: '2026test', team: 4744, session, storage, fetcher});
		expect(snapshot.data.matches).toHaveLength(2);
		expect((await cachedVisionTeam(storage, base, session.uid, '2026test', 4744))?.data.matches).toHaveLength(2);
	});
	test('revoked access clears every vision cache for that user and never falls back', async () => {
		const storage = new MemoryStorage();
		const options = {base, event: '2026test', team: 4744, session, storage};
		await loadVisionTeam({...options, fetcher: success});
		await storage.setItem('vision:v1:other-user:keep', 'other');
		const denied = (async () => Response.json({}, {status: 403})) as typeof fetch;
		await expect(loadVisionTeam({...options, fetcher: denied})).rejects.toBeInstanceOf(VisionAccessError);
		expect(await cachedVisionTeam(storage, base, session.uid, '2026test', 4744)).toBeNull();
		expect(storage.values.get('vision:v1:other-user:keep')).toBe('other');
	});
	test('refreshes a rejected ID token once', async () => {
		const refreshes: boolean[] = [], headers: string[] = [];
		const user = {uid: 'u', getIdToken: async (refresh = false) => { refreshes.push(refresh); return refresh ? 'new' : 'old'; }};
		const fetcher = (async (_url, init) => {
			headers.push(new Headers(init?.headers).get('Authorization')!);
			expect(init?.redirect).toBe('error');
			return Response.json({}, {status: headers.length === 1 ? 401 : 200});
		}) as typeof fetch;
		expect((await authorizedFetch(base, '/v1/events', user, fetcher)).status).toBe(200);
		expect(refreshes).toEqual([false, true]);
		expect(headers).toEqual(['Bearer old', 'Bearer new']);
	});
	test('does not persist a response after switching accounts', async () => {
		const storage = new MemoryStorage();
		await expect(loadVisionTeam({base, event: '2026test', team: 4744, session, storage, fetcher: success, active: () => false})).rejects.toBeInstanceOf(VisionAccessError);
		expect(storage.values.size).toBe(0);
	});
	test('rejects mismatched event/robot data and removes cache on logout', async () => {
		const storage = new MemoryStorage();
		const wrong = (async () => Response.json({...data, team_number: 1})) as typeof fetch;
		await expect(loadVisionTeam({base, event: '2026test', team: 4744, session, storage, fetcher: wrong})).rejects.toThrow('Invalid vision response');
		await loadVisionTeam({base, event: '2026test', team: 4744, session, storage, fetcher: success});
		await clearVisionCache(storage, session.uid);
		expect(storage.values.size).toBe(0);
	});
});
describe('source comparison', () => {
	test('sums human fuel phases including endgame, excluding climb, and rejects incomplete estimates', () => {
		const human = {isScoreComplete: true, autonomous_fuel_scored: 5, teleop_fuel_scored: 12, endgame_fuel_scored: 8, totalScore: 55};
		expect(humanFuel(human, 2026)).toBe(25);
		expect(humanFuel({...human, isScoreComplete: false}, 2026)).toBeNull();
		expect(humanFuel(human, 2025)).toBeNull();
		expect(humanFuel({...human, endgame_fuel_scored: undefined}, 2026)).toBeNull();
	});
	test('unknown, invalidated and event-level estimates never become zero or per-match fuel', () => {
		const match = structuredClone(data.matches[0]!);
		expect(fuelPoints(match, 'total_points')).toBe(25);
		match.robots[0]!.quality.attribution_invalidated = true;
		expect(fuelPoints(match, 'total_points')).toBeNull();
		match.robots[0]!.quality.attribution_invalidated = false;
		match.robots[0]!.metrics.shooting_passing!.scope = 'event';
		expect(fuelPoints(match, 'total_points')).toBeNull();
		expect(mean([null, null])).toBeNull();
		expect(mean([null, 0, 10])).toBe(5);
	});
});
