import {withStorageLock, type StorageLock} from "./storageLock";

export type PitDraft = {
	id: string;
	ownerId: string;
	eventId: string;
	teamNumber: string;
	year: number;
	data: Record<string, unknown>;
};

export type MatchDraft = PitDraft & {gameNumber: string; matchType: 'qualification' | 'practice'};

type Storage = {
	getItem(key: string): Promise<string | null>;
	setItem(key: string, value: string): Promise<void>;
	removeItem(key: string): Promise<void>;
};

// One unfinished match per event/account, so starting another match never
// silently overwrites an earlier draft. Disk operations are serialized.
class DraftStorage<T extends PitDraft> {
	private lock: Promise<unknown> = Promise.resolve();

	constructor(private storage: Storage, private namespace: string, private kind: 'match' | 'pit', private valid: (draft: T) => boolean, private same: (a: T, b: T) => boolean, private crossContextLock: StorageLock = withStorageLock) {}

	private key(ownerId: string, eventId: string) {
		return `${this.namespace}:${this.kind}-draft:v1:${encodeURIComponent(ownerId)}:${encodeURIComponent(eventId)}`;
	}

	private run<T>(work: () => Promise<T>): Promise<T> {
		const job = this.lock.then(() => this.crossContextLock(`draft:${this.namespace}:${this.kind}`, work));
		this.lock = job.catch(() => {});
		return job;
	}

	private async read(ownerId: string, eventId: string): Promise<T | null> {
		const raw = await this.storage.getItem(this.key(ownerId, eventId));
		if (!raw) return null;
		const draft = JSON.parse(raw) as T;
		if (!draft || draft.ownerId !== ownerId || draft.eventId !== eventId || !draft.id ||
			!draft.data || typeof draft.data !== 'object' || !draft.teamNumber ||
			!Number.isInteger(draft.year) || !this.valid(draft)) {
			throw new Error(`Saved ${this.kind} draft is unreadable.`);
		}
		return draft;
	}

	load(ownerId: string, eventId: string) {
		return this.run(() => this.read(ownerId, eventId));
	}

	begin(proposed: T) {
		return this.run(async () => {
			const existing = await this.read(proposed.ownerId, proposed.eventId);
			if (existing) {
				if (existing.teamNumber !== proposed.teamNumber || existing.year !== proposed.year || !this.same(existing, proposed)) {
					throw new Error(`An unfinished ${this.kind} is saved. Return to the event to resume or discard it first.`);
				}
				return existing;
			}
			await this.storage.setItem(this.key(proposed.ownerId, proposed.eventId), JSON.stringify(proposed));
			return proposed;
		});
	}

	save(draft: T) {
		// Snapshot values now, rather than after earlier asynchronous writes finish.
		const payload = JSON.stringify(draft);
		return this.run(async () => {
			const existing = await this.read(draft.ownerId, draft.eventId);
			if (existing?.id === draft.id) await this.storage.setItem(this.key(draft.ownerId, draft.eventId), payload);
		});
	}

	remove(draft: Pick<PitDraft, 'ownerId' | 'eventId' | 'id'>) {
		return this.run(async () => {
			const existing = await this.read(draft.ownerId, draft.eventId);
			if (existing?.id === draft.id) await this.storage.removeItem(this.key(draft.ownerId, draft.eventId));
		});
	}
}

export class MatchDraftStorage extends DraftStorage<MatchDraft> {
	constructor(storage: Storage, namespace: string, lock?: StorageLock) {
		super(storage, namespace, 'match',
			draft => !!draft.gameNumber && ['qualification', 'practice'].includes(draft.matchType),
			(a, b) => a.gameNumber === b.gameNumber && a.matchType === b.matchType, lock);
	}
}

export class PitDraftStorage extends DraftStorage<PitDraft> {
	constructor(storage: Storage, namespace: string, lock?: StorageLock) {
		super(storage, namespace, 'pit', () => true, () => true, lock);
	}
}
