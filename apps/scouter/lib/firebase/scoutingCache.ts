import AsyncStorage from "@react-native-async-storage/async-storage";
import {Observable} from "rxjs";
import {
	type DocumentData, type DocumentReference, type Query, onSnapshot, Timestamp,
} from "firebase/firestore";
import {db} from "./firestore";
import {shouldUseFirebaseEmulator} from "./emulator";

export type CachedDoc = {
	id: string;
	exists: () => boolean;
	data: () => DocumentData | undefined;
};

export type CachedCollectionDoc = {id: string; data: () => DocumentData};
type StoredDoc = {id: string; data: DocumentData};
type SnapshotValue<T> = {value: T; confirmed: boolean};

const cacheKey = (uid: string, name: string) =>
	`scouting-cache:v1:${db.app.options.projectId}:${shouldUseFirebaseEmulator ? 'emulator' : 'live'}:${uid}:${name}`;

function cached<T>(key: string, listen: (next: (snapshot: SnapshotValue<T>) => void, error: (error: Error) => void) => () => void) {
	return new Observable<T>(subscriber => {
		let unsubscribe: (() => void) | undefined;
		let hasPersisted = false;
		void (async () => {
			try {
				const value = await AsyncStorage.getItem(key);
				if (subscriber.closed) return;
				if (value !== null) {
					const parsed = JSON.parse(value, (_, v) =>
						v?.type === 'firestore/timestamp/1.0' ? Timestamp.fromJSON(v) : v);
					hasPersisted = true;
					subscriber.next(parsed as T);
				}
			} catch (error) {
				console.warn('Could not read scouting cache', error);
			}
			if (subscriber.closed) return;
			unsubscribe = listen(({value, confirmed}) => {
				// Firebase's in-memory cache can be empty after a native cold start.
				// Only a server-confirmed snapshot may replace a saved offline snapshot.
				if (confirmed) {
					hasPersisted = true;
					void AsyncStorage.setItem(key, JSON.stringify(value)).catch(error => console.warn('Could not update scouting cache', error));
				}
				if (confirmed || !hasPersisted) subscriber.next(value);
			}, error => {
				if (['permission-denied', 'unauthenticated'].includes((error as {code?: string}).code ?? '')) {
					void AsyncStorage.removeItem(key).catch(() => {});
				}
				subscriber.error(error);
			});
		})().catch(error => subscriber.error(error));
		return () => unsubscribe?.();
	});
}

export function observeCachedCollection(ref: Query, uid: string, name: string) {
	return new Observable<CachedCollectionDoc[]>(subscriber => cached<StoredDoc[]>(cacheKey(uid, name), (next, error) =>
		onSnapshot(ref, {includeMetadataChanges: true}, snapshot => next({
			value: snapshot.docs.map(doc => ({id: doc.id, data: doc.data()})),
			confirmed: !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites,
		}), error),
	).subscribe({
		next: docs => subscriber.next(docs.map(doc => ({id: doc.id, data: () => doc.data}))),
		error: error => subscriber.error(error),
	}));
}

export function observeCachedDoc(ref: DocumentReference, uid: string, name = ref.path) {
	return new Observable<CachedDoc>(subscriber => cached<DocumentData | null>(cacheKey(uid, name), (next, error) =>
		onSnapshot(ref, {includeMetadataChanges: true}, snapshot => next({
			value: snapshot.data() ?? null,
			confirmed: !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites,
		}), error),
	).subscribe({
		next: data => subscriber.next({id: ref.id, exists: () => data !== null, data: () => data ?? undefined}),
		error: error => subscriber.error(error),
	}));
}

// Readiness is based on actual server-confirmed persisted snapshots, not
// initial empty Firestore in-memory snapshots or merely a loaded screen.
export async function hasOfflineEventData(uid: string, profile: {type: string; team: number}, eventId: string) {
	try {
		const keys = [
			`users/${uid}`,
			`events:${profile.type}:${profile.team}`,
			`events/${eventId}/activeUsers/${uid}`,
			`matches:${eventId}`,
			`assignments:${eventId}`,
		].map(name => cacheKey(uid, name));
		const stored = await AsyncStorage.multiGet(keys);
		if (stored.some(([, value]) => value === null)) return false;
		const [savedProfile, events, access, matches, assignments] = stored.map(([, value]) => JSON.parse(value!));
		return !!savedProfile && Array.isArray(events) && events.some(event => event.id === eventId && event.data?.active !== false) &&
			access?.active === true && Array.isArray(matches) && Array.isArray(assignments);
	} catch {
		return false;
	}
}
