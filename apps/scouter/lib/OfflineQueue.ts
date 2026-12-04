import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { AppState, Platform } from 'react-native';
import { doc, collection } from 'firebase/firestore';
import { makeAutoObservable, runInAction } from 'mobx';
import { db } from "@/lib/firebase/firestore";
import { auth } from "@/lib/firebase/auth";
import { ReportQueue, type ReportData, type QueuedReport } from './reportQueue';
import {uploadReport} from "@/lib/firebase/reportUpload";
import {shouldUseFirebaseEmulator} from "@/lib/firebase/emulator";

class OfflineReportQueue {
	reports: QueuedReport[] = [];
	isSyncing = false;
	storageError = '';
	private queue = new ReportQueue(
		AsyncStorage,
		() => doc(collection(db, 'events')).id,
		reports => runInAction(() => {
			this.reports = reports;
		}),
		shouldUseFirebaseEmulator ? "unsent_games_emulator" : undefined,
	);

	constructor() {
		makeAutoObservable(this, {}, {autoBind: true});
	}

	async saveUnsentGameData(data: ReportData, submissionId?: string) {
		// A failed write must reject, so the form remains open.
		await this.queue.enqueue(data, submissionId);
		runInAction(() => {
			this.storageError = '';
		});
		void this.resendUnsentGameData();
	}

	async resendUnsentGameData() {
		if (this.isSyncing) return;
		const user = auth.currentUser;
		try {
			this.isSyncing = true;
			await this.queue.refresh();
			if (!user || user.isAnonymous) return;
			const network = await NetInfo.fetch();
			if (network.isConnected === false || (!shouldUseFirebaseEmulator && network.isInternetReachable === false)) return;
			await this.queue.flush(user.uid, report => uploadReport(db, report, () => auth.currentUser?.uid), () => auth.currentUser?.uid === user.uid);
			runInAction(() => {
				this.storageError = '';
			});
		} catch (e) {
			console.warn('Could not read or update the local report queue', e);
			runInAction(() => {
				this.storageError = 'Could not access saved reports. Retry before closing the app.';
			});
		} finally {
			runInAction(() => {
				this.isSyncing = false;
			});
		}
	}

	listenForConnectivityAndResend() {
		const unsubscribe = NetInfo.addEventListener(state => {
			if (state.isConnected && (shouldUseFirebaseEmulator || state.isInternetReachable !== false)) void this.resendUnsentGameData();
		});
		const unsubscribeAuth = auth.onAuthStateChanged(() => {
			void this.resendUnsentGameData();
		});
		const appState = AppState.addEventListener('change', state => {
			if (state === 'active') void this.resendUnsentGameData();
		});
		const onWebResume = () => {
			if (document.visibilityState !== 'hidden') void this.resendUnsentGameData();
		};
		const onStorage = (event: StorageEvent) => {
			if (event.key?.includes('unsent_games')) onWebResume();
		};
		if (Platform.OS === 'web') {
			window.addEventListener('online', onWebResume);
			document.addEventListener('visibilitychange', onWebResume);
			window.addEventListener('storage', onStorage);
		}
		const interval = setInterval(() => {
			if (Platform.OS === 'web' ? document.visibilityState !== 'hidden' : AppState.currentState === 'active') void this.resendUnsentGameData();
		}, 15000);
		void this.resendUnsentGameData();
		return () => {
			unsubscribe();
			unsubscribeAuth();
			appState.remove();
			if (Platform.OS === 'web') {
				window.removeEventListener('online', onWebResume);
				document.removeEventListener('visibilitychange', onWebResume);
				window.removeEventListener('storage', onStorage);
			}
			clearInterval(interval);
		};
	}
}


export const OfflineQueue = new OfflineReportQueue();
