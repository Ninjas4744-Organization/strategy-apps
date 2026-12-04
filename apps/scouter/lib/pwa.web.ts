import {useSyncExternalStore} from "react";

type PwaStatus = {
	status: 'preparing' | 'ready' | 'unavailable' | 'error';
	updateWaiting: boolean;
	persistent: boolean | null;
	online: boolean;
};

let state: PwaStatus = {
	status: 'preparing',
	updateWaiting: false,
	persistent: null,
	online: typeof navigator !== 'undefined' && navigator.onLine,
};
const listeners = new Set<() => void>();
let registration: ServiceWorkerRegistration | undefined;
let started = false;
let checking: Promise<void> | undefined;

const update = (patch: Partial<PwaStatus>) => {
	state = {...state, ...patch};
	listeners.forEach(listener => listener());
};
const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

export const usePwaStatus = () => useSyncExternalStore(subscribe, () => state, () => state);

function checkShell(controller: ServiceWorker, type: 'CHECK_SHELL' | 'REPAIR_SHELL', timeout: number) {
	return new Promise<boolean>((resolve) => {
		const channel = new MessageChannel();
		const finish = (ready: boolean) => {
			clearTimeout(timer);
			channel.port1.close();
			resolve(ready);
		};
		const timer = setTimeout(() => finish(false), timeout);
		channel.port1.onmessage = event => finish(event.data?.ready === true);
		try {
			controller.postMessage({type}, [channel.port2]);
		} catch {
			finish(false);
		}
	});
}

async function check() {
	if (checking) return checking;
	checking = (async () => {
		const controller = navigator.serviceWorker.controller;
		update({online: navigator.onLine, updateWaiting: !!registration?.waiting});
		if (!controller) {
			update({status: registration?.installing ? 'preparing' : 'error'});
			return;
		}
		let ready = await checkShell(controller, 'CHECK_SHELL', 4000);
		if (!ready && navigator.onLine) {
			update({status: 'preparing'});
			ready = await checkShell(controller, 'REPAIR_SHELL', 120000);
		}
		update({status: ready ? 'ready' : 'error'});
		try {
			update({persistent: await navigator.storage?.persisted?.() ?? null});
		} catch {
			// A storage permission check must not prevent scouting.
		}
	})().finally(() => {
		checking = undefined;
	});
	return checking;
}

function watchRegistration(next: ServiceWorkerRegistration) {
	registration = next;
	const watchInstalling = () => {
		const worker = next.installing;
		worker?.addEventListener('statechange', () => {
			if (worker.state === 'installed' || worker.state === 'activated' || worker.state === 'redundant') void check();
		});
	};
	next.addEventListener('updatefound', watchInstalling);
	watchInstalling();
}

export function startPwa() {
	if (started || typeof window === 'undefined') return;
	started = true;
	if (__DEV__ || !window.isSecureContext || !('serviceWorker' in navigator)) {
		update({status: 'unavailable'});
		return;
	}
	navigator.serviceWorker.addEventListener('controllerchange', () => {
		void check();
	});
	window.addEventListener('online', () => {
		update({online: true});
		void check();
		void registration?.update().catch(() => {});
	});
	window.addEventListener('offline', () => {
		update({online: false});
	});
	const initialize = async () => {
		try {
			const existing = await navigator.serviceWorker.getRegistration('/');
			if (existing) {
				watchRegistration(existing);
				void check();
				if (navigator.onLine) void existing.update().catch(() => {});
			} else {
				watchRegistration(await navigator.serviceWorker.register('/sw.js', {scope: '/', updateViaCache: 'none'}));
				void check();
			}
		} catch {
			// An already-controlled page can still start offline even if the
			// browser could not check for a new service worker over the network.
			if (navigator.serviceWorker.controller) void check();
			else update({status: 'error'});
		}
	};
	void initialize();
}

export async function prepareOfflineStorage() {
	try {
		const persistent = await navigator.storage?.persist?.() ?? null;
		update({persistent});
	} catch {
		update({persistent: null});
	}
	// A button press also retries a failed first installation while online.
	if (!registration && navigator.onLine && 'serviceWorker' in navigator) {
		try {
			watchRegistration(await navigator.serviceWorker.register('/sw.js', {scope: '/', updateViaCache: 'none'}));
		} catch {
			update({status: 'error'});
		}
	}
	if ('serviceWorker' in navigator) void check();
}
