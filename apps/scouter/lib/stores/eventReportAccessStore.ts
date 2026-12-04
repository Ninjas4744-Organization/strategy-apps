import {action, computed, makeObservable, observable, runInAction} from "mobx";
import {doc} from "firebase/firestore";
import {type Subscription} from "rxjs";
import {db} from "@/lib/firebase/firestore";
import {observeCachedDoc, type CachedDoc} from "@/lib/firebase/scoutingCache";
import userStore from "@/lib/stores/userStore";

type EventAccess = {
	[eventId: string]: boolean;
};

class EventReportAccessStore {
	isLoading: boolean = false;
	access: EventAccess = {};
	private subscriptions: Subscription[] = [];
	private pending = new Set<string>();

	constructor() {
		makeObservable(this, {
			isLoading: observable,
			access: observable.ref,
			subscribeForEvents: action.bound,
			unsubscribe: action.bound,
			reset: action.bound,
			applyAccessDoc: action.bound,
			reportableEventIds: computed,
		});
	}

	reset() {
		this.access = {};
		this.pending.clear();
		this.isLoading = false;
	}

	applyAccessDoc(eventId: string, snapshot: CachedDoc) {
		this.access = {
			...this.access,
			[eventId]: snapshot.exists() && snapshot.data()?.active === true,
		};
		this.pending.delete(eventId);
		this.isLoading = this.pending.size > 0;
	}

	subscribeForEvents(eventIds: string[]) {
		this.unsubscribe();

		const userId = userStore.user?.uid;
		if (!userId || userStore.user?.isAnonymous || eventIds.length === 0) {
			this.reset();
			return;
		}

		this.pending = new Set(eventIds);
		this.isLoading = true;
		this.access = {};
		this.subscriptions = eventIds.map(eventId => observeCachedDoc(doc(db, 'events', eventId, 'activeUsers', userId), userId).subscribe({
			next: snapshot => {
				runInAction(() => this.applyAccessDoc(eventId, snapshot));
			},
			error: () => {
				runInAction(() => this.applyAccessDoc(eventId, {id: userId, exists: () => false, data: () => undefined}));
			},
		}));
	}

	unsubscribe() {
		for (const subscription of this.subscriptions) {
			subscription.unsubscribe();
		}
		this.subscriptions = [];
		this.reset();
	}

	canReport(eventId: string) {
		return this.access[eventId] === true;
	}

	get reportableEventIds() {
		return Object.entries(this.access)
			.filter(([, canReport]) => canReport)
			.map(([eventId]) => eventId);
	}
}

const eventReportAccessStore = new EventReportAccessStore();
export default eventReportAccessStore;
