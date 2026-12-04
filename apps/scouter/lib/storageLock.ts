export type StorageLock = <T>(name: string, work: () => Promise<T>) => Promise<T>;

// Native uses process-local locks. Browser windows for the same installed app
// must also coordinate read-modify-write operations across tabs.
export const withStorageLock: StorageLock = (name, work) => {
	if (typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function') {
		return navigator.locks.request(`ninja-scouter:${name}`, {mode: 'exclusive'}, work);
	}
	return work();
};
