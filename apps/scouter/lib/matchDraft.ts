export type MatchDraft = {
	id: string;
	ownerId: string;
	eventId: string;
	teamNumber: string;
	gameNumber: string;
	year: number;
	matchType: 'qualification' | 'practice';
	data: Record<string, unknown>;
};

type Storage = {
	getItem(key: string): Promise<string | null>;
	setItem(key: string, value: string): Promise<void>;
	removeItem(key: string): Promise<void>;
};

// One unfinished match per event/account, so starting another match never
// silently overwrites an earlier draft. Disk operations are serialized.
export class MatchDraftStorage {
	private lock: Promise<unknown> = Promise.resolve();

	constructor(private storage: Storage, private namespace: string) {}

	private key(ownerId: string, eventId: string) {
		return `${this.namespace}:match-draft:v1:${encodeURIComponent(ownerId)}:${encodeURIComponent(eventId)}`;
	}

	private run<T>(work: () => Promise<T>): Promise<T> {
		const job = this.lock.then(work);
		this.lock = job.catch(() => {});
		return job;
	}

	private async read(ownerId: string, eventId: string): Promise<MatchDraft | null> {
		const raw = await this.storage.getItem(this.key(ownerId, eventId));
		if (!raw) return null;
		const draft = JSON.parse(raw) as MatchDraft;
		if (!draft || draft.ownerId !== ownerId || draft.eventId !== eventId || !draft.id ||
			!draft.data || typeof draft.data !== 'object' || !draft.teamNumber || !draft.gameNumber ||
			!Number.isInteger(draft.year) || !['qualification', 'practice'].includes(draft.matchType)) {
			throw new Error('Saved match draft is unreadable.');
		}
		return draft;
	}

	load(ownerId: string, eventId: string) {
		return this.run(() => this.read(ownerId, eventId));
	}

	begin(proposed: MatchDraft) {
		return this.run(async () => {
			const existing = await this.read(proposed.ownerId, proposed.eventId);
			if (existing) {
				if (existing.teamNumber !== proposed.teamNumber || existing.gameNumber !== proposed.gameNumber ||
					existing.matchType !== proposed.matchType || existing.year !== proposed.year) {
					throw new Error('An unfinished match is saved. Return to the event to resume or discard it first.');
				}
				return existing;
			}
			await this.storage.setItem(this.key(proposed.ownerId, proposed.eventId), JSON.stringify(proposed));
			return proposed;
		});
	}

	save(draft: MatchDraft) {
		// Snapshot values now, rather than after earlier asynchronous writes finish.
		const payload = JSON.stringify(draft);
		return this.run(async () => {
			const existing = await this.read(draft.ownerId, draft.eventId);
			if (existing?.id === draft.id) await this.storage.setItem(this.key(draft.ownerId, draft.eventId), payload);
		});
	}

	remove(draft: Pick<MatchDraft, 'ownerId' | 'eventId' | 'id'>) {
		return this.run(async () => {
			const existing = await this.read(draft.ownerId, draft.eventId);
			if (existing?.id === draft.id) await this.storage.removeItem(this.key(draft.ownerId, draft.eventId));
		});
	}
}
