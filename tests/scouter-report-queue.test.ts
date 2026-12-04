import {describe, expect, test} from "bun:test";
import {ReportQueue, REPORT_STORAGE_KEY, type ReportData, type QueuedReport} from "../apps/scouter/lib/reportQueue";

const report = (match: number, owner = 'scout-a'): ReportData => ({
	type: 'game', eventId: 'event', team_number: 4744, game_number: match, scouter_id: owner,
	match_type: 'qualification', autonomous_fuel_scored: [{pageNum: 0, shotPct: 50, missCount: 1, batchNumber: 0}],
});

function memoryStorage(initial: string | null = null, lock?: import("../apps/scouter/lib/storageLock").StorageLock) {
	let data = initial;
	let fail = false;
	let counter = 0;
	const storage = {
		async getItem(key: string) { expect(key).toBe(REPORT_STORAGE_KEY); return data; },
		async setItem(key: string, value: string) {
			expect(key).toBe(REPORT_STORAGE_KEY);
			if (fail) throw new Error('disk full');
			data = value;
		},
	};
	return {
		newQueue: () => new ReportQueue(storage, () => String(++counter), () => {}, REPORT_STORAGE_KEY, lock),
		failWrites: (value: boolean) => { fail = value; },
		raw: () => data,
	};
}

describe('durable scouting queue', () => {
	test('simultaneous saves keep both reports and survive a restart', async () => {
		const storage = memoryStorage();
		const queue = storage.newQueue();
		await Promise.all([queue.enqueue(report(1)), queue.enqueue(report(2))]);
		const restored = await storage.newQueue().refresh();
		expect(restored.map(item => item.game_number)).toEqual([1, 2]);
		expect(restored[0]?.autonomous_fuel_scored).toEqual(report(1).autonomous_fuel_scored);
	});

	test('independent browser contexts serialize concurrent writes and uploads', async () => {
		const locks = new Map<string, Promise<unknown>>();
		const shared: import("../apps/scouter/lib/storageLock").StorageLock = (name, work) => {
			const next = (locks.get(name) ?? Promise.resolve()).then(work);
			locks.set(name, next.catch(() => {}));
			return next;
		};
		const storage = memoryStorage(null, shared);
		const a = storage.newQueue();
		const b = storage.newQueue();
		await Promise.all([a.enqueue(report(1)), b.enqueue(report(2))]);
		expect((await b.refresh()).map(item => item.game_number)).toEqual([1, 2]);
		const uploads: number[] = [];
		const send = async (item: QueuedReport) => { uploads.push(item.game_number!); };
		await Promise.all([a.flush("scout-a", send, () => true), b.flush("scout-a", send, () => true)]);
		expect(uploads).toEqual([1, 2]);
		expect(await a.refresh()).toEqual([]);
	});

	test('failed storage writes reject instead of reporting false success', async () => {
		const storage = memoryStorage();
		const queue = storage.newQueue();
		await queue.enqueue(report(1));
		storage.failWrites(true);
		await expect(queue.enqueue(report(2))).rejects.toThrow('disk full');
		expect((await queue.refresh()).map(item => item.game_number)).toEqual([1]);
	});

	test('saving during upload does not erase the newly saved report', async () => {
		const storage = memoryStorage();
		const queue = storage.newQueue();
		await queue.enqueue(report(1));
		let release!: () => void;
		let started!: () => void;
		const began = new Promise<void>(r => started = r);
		const gate = new Promise<void>(r => release = r);
		const syncing = queue.flush('scout-a', async () => { started(); await gate; }, () => true);
		await began;
		await queue.enqueue(report(2));
		release();
		await syncing;
		expect((await queue.refresh()).map(item => item.game_number)).toEqual([2]);
	});

	test('parallel flushes are single-flight; failed reports keep type and error', async () => {
		const queue = memoryStorage().newQueue();
		await queue.enqueue(report(1));
		await queue.enqueue({...report(2), type: 'pit'});
		const attempts: string[] = [];
		const fail = async (item: QueuedReport) => { attempts.push(item.type); throw new Error('offline'); };
		await Promise.all([queue.flush('scout-a', fail, () => true), queue.flush('scout-a', fail, () => true)]);
		expect(attempts).toEqual(['game', 'pit']);
		const pending = await queue.refresh();
		expect(pending.every(item => item.queue_error === 'offline')).toBe(true);
		await queue.flush('scout-a', async () => {}, () => true);
		expect(await queue.refresh()).toEqual([]);
	});

	test('does not send reports belonging to a different or unknown account', async () => {
		const storage = memoryStorage(JSON.stringify([report(1), report(2, 'scout-b'), {...report(3), scouter_id: undefined}]));
		const queue = storage.newQueue();
		const sent: number[] = [];
		await queue.flush('scout-a', async item => { sent.push(item.game_number!); }, () => true);
		expect(sent).toEqual([1]);
		expect((await queue.refresh()).map(item => item.game_number)).toEqual([2, 3]);
	});

	test('legacy reports get stable IDs; malformed local data is not overwritten', async () => {
		const queue = memoryStorage(JSON.stringify([report(1)])).newQueue();
		expect((await queue.refresh())[0]?.queue_id).toBe((await queue.refresh())[0]?.queue_id);
		const broken = memoryStorage('{broken');
		await expect(broken.newQueue().enqueue(report(2))).rejects.toThrow();
		expect(broken.raw()).toBe('{broken');
	});

	test('duplicate pending matches are rejected, practice is separate', async () => {
		const queue = memoryStorage().newQueue();
		await queue.enqueue(report(1));
		await expect(queue.enqueue(report(1))).rejects.toThrow('already waiting');
		await queue.enqueue({...report(1), match_type: 'practice'});
		expect(await queue.refresh()).toHaveLength(2);
	});

	test('recovered draft resubmission uses its stable ID without creating a second queued report', async () => {
		const storage = memoryStorage();
		const first = await storage.newQueue().enqueue(report(1), 'draft-1');
		const retry = storage.newQueue();
		const recovered = await retry.enqueue(report(1), 'draft-1');
		expect(recovered).toEqual(first);
		expect(await retry.refresh()).toHaveLength(1);
		await retry.flush('scout-a', async () => {}, () => true);
		const afterUpload = await retry.enqueue(report(1), 'draft-1');
		expect(afterUpload.queue_id).toBe(first.queue_id);
	});

	test('a sign-out during flush stops subsequent uploads', async () => {
		const queue = memoryStorage().newQueue();
		await queue.enqueue(report(1));
		await queue.enqueue(report(2));
		let signedIn = true;
		await queue.flush('scout-a', async () => { signedIn = false; }, () => signedIn);
		expect((await queue.refresh()).map(item => item.game_number)).toEqual([2]);
	});

	test('retains the stable ID when an upload succeeds but queue cleanup fails', async () => {
		const storage = memoryStorage();
		const queue = storage.newQueue();
		const saved = await queue.enqueue(report(1));
		await expect(queue.flush('scout-a', async () => { storage.failWrites(true); }, () => true)).rejects.toThrow('disk full');
		storage.failWrites(false);
		const restored = await storage.newQueue().refresh();
		expect(restored[0]?.queue_id).toBe(saved.queue_id);
	});
});
