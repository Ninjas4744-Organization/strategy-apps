import {withStorageLock, type StorageLock} from "./storageLock";

export type ReportData = {
	type: 'game' | 'pit';
	eventId: string;
	team_number: number;
	game_number?: number;
	match_type?: 'qualification' | 'practice';
	scouter_id?: string;
	[key: string]: unknown;
};

export type QueuedReport = ReportData & {
	queue_id: string;
	queue_error?: string;
	queued_at?: number;
};

type QueueStorage = {
	getItem(key: string): Promise<string | null>;
	setItem(key: string, value: string): Promise<void>;
};

export const REPORT_STORAGE_KEY = 'unsent_games';

const reportKey = (report: ReportData) => JSON.stringify([
	report.scouter_id, report.eventId, report.type, String(Number(report.team_number)),
	report.type === 'game' ? report.match_type ?? 'qualification' : '',
	report.type === 'game' ? String(Number(report.game_number)) : '',
]);

export class ReportQueue {
	private storageLock: Promise<unknown> = Promise.resolve();
	private flushPromise: Promise<void> | null = null;

	constructor(
		private storage: QueueStorage,
		private newId: () => string,
		private onChange: (reports: QueuedReport[]) => void,
		private storageKey = REPORT_STORAGE_KEY,
		private crossContextLock: StorageLock = withStorageLock,
	) {}

	// Serialize disk reads and writes, but never hold the lock while uploading.
	private locked<T>(work: () => Promise<T>): Promise<T> {
		const result = this.storageLock.then(() => this.crossContextLock(`queue:${this.storageKey}`, work));
		this.storageLock = result.catch(() => {});
		return result;
	}

	private async read(): Promise<QueuedReport[]> {
		const raw = await this.storage.getItem(this.storageKey);
		const parsed = raw ? JSON.parse(raw) : [];
		if (!Array.isArray(parsed) || parsed.some(item => !item || typeof item !== 'object')) {
			throw new Error('Saved report queue is unreadable.');
		}
		// Keep reports written by older versions, assigning stable IDs before retrying.
		const reports = parsed.map(item => ({...item, queue_id: item.queue_id || this.newId()}));
		if (parsed.some(item => !item.queue_id)) await this.write(reports);
		else this.onChange(reports);
		return reports;
	}

	private async write(reports: QueuedReport[]) {
		await this.storage.setItem(this.storageKey, JSON.stringify(reports));
		this.onChange(reports);
	}

	refresh() {
		return this.locked(() => this.read());
	}

	enqueue(report: ReportData, submissionId?: string) {
		return this.locked(async () => {
			const reports = await this.read();
			const existing = reports.find(item => reportKey(item) === reportKey(report));
			if (existing) {
				// A match draft may survive an app kill between saving the report and clearing the draft.
				if (submissionId && existing.queue_id === submissionId) return existing;
				throw new Error('A report for this target is already waiting to upload on this device.');
			}
			const item = {...report, queue_id: submissionId ?? this.newId(), queued_at: Date.now()};
			await this.write([...reports, item]);
			return item;
		});
	}

	flush(userId: string, upload: (report: QueuedReport) => Promise<void>, isCurrentUser: () => boolean) {
		if (this.flushPromise) return this.flushPromise;
		this.flushPromise = this.crossContextLock(`upload:${this.storageKey}`, async () => {
			const reports = await this.refresh();
			for (const report of reports) {
				// Never upload another account's reports, or guess who owns a legacy report.
				if (!isCurrentUser()) break;
				if (report.scouter_id !== userId) continue;
				let error: string | undefined;
				try {
					await upload(report);
				} catch (e) {
					error = e instanceof Error ? e.message : 'Upload failed. Try again.';
				}
				await this.locked(async () => {
					const current = await this.read();
					await this.write(error
						? current.map(item => item.queue_id === report.queue_id ? {...item, queue_error: error} : item)
						: current.filter(item => item.queue_id !== report.queue_id));
				});
			}
		}).finally(() => {
			this.flushPromise = null;
		});
		return this.flushPromise;
	}
}
