import {action, makeObservable, observable, runInAction} from "mobx";
import {collection, doc, query, runTransaction, updateDoc, where} from "firebase/firestore";
import {db} from "@/lib/firebase/firestore";
import {UserType} from "@/lib/interfaces/UserType";
import {Event} from "@/lib/models/Event";
import userStore from "@/lib/stores/userStore";
import {TBAEventSimple} from "@/lib/interfaces/TBAEventSimple";
import {TBA} from "@/lib/hooks/tba";
import {showSnackbar} from "@ninjas-strategy/ui";
import {type Subscription} from "rxjs";
import {observeCachedCollection, type CachedCollectionDoc} from "@/lib/firebase/scoutingCache";
import {demoData} from "@/lib/demo/data";

type Events = {
	[eventId: string]: Event;
};

type RouterLike = {
	back: () => void;
};

class EventsStore {
	isLoading: boolean = true;
	isCreating = false;
	events: Events = {};
	private subscription: Subscription | null = null;

	constructor() {
		makeObservable(this, {
			isLoading: observable,
			isCreating: observable,
			events: observable.ref,
			subscribe: action.bound,
			unsubscribe: action.bound,
			reset: action.bound,
			applyEvents: action.bound,
			createEvent: action.bound,
			setEventActive: action.bound,
		});
	}

	reset() {
		this.events = {};
		this.isLoading = false;
	}

	applyEvents(docs: CachedCollectionDoc[]) {
		const nextEvents: Events = {};
		for (const eventDoc of docs) {
			const eventData = eventDoc.data();
			const event = Event.fromMap(eventDoc.id, eventData);
			nextEvents[event.id] = event;
		}
		this.events = nextEvents;
		this.isLoading = false;
	}

	subscribe() {
		if (this.subscription) {
			this.subscription.unsubscribe();
			this.subscription = null;
		}

		const userData = userStore.userData;
		if (userStore.isDemo) {
			this.subscription = demoData.observe("events").subscribe(docs => runInAction(() => this.applyEvents(docs)));
			return;
		}
		if (!userStore.user || !userData) {
			this.reset();
			return;
		}

		let eventsRef = query(collection(db, 'events'));
		if (userData.type !== UserType.APP_ADMIN) {
			eventsRef = query(eventsRef, where('teams', 'array-contains', `frc${userData?.team}`));
		}

		eventsRef = query(eventsRef, where('event_code', '!=', 'demo'));

		this.isLoading = true;
		const $events = observeCachedCollection(eventsRef, userStore.user?.uid ?? "", `events:${userData?.type ?? "demo"}:${userData?.team ?? ""}`);
		this.subscription = $events.subscribe({
			next: events => {
				runInAction(() => {
					this.applyEvents(events);
				});
			},
			error: error => {
				showSnackbar(`Failed to load events: ${error.message}`);
				runInAction(() => {
					this.events = {};
					this.isLoading = false;
				});
			},
		});
	}

	unsubscribe() {
		if (this.subscription) {
			this.subscription.unsubscribe();
		}
		this.subscription = null;
		this.reset();
	}

	async createEvent(eventData: TBAEventSimple, router: RouterLike) {
		if (userStore.isDemo) return;
		if (this.isCreating) return;
		this.isCreating = true;
		try {
			const teamsRes = await TBA(`/event/${eventData.key}/teams/keys`);
			if (!Array.isArray(teamsRes.data) || !teamsRes.data.length) throw new Error('No teams found for this event.');
			const eventsRef = doc(db, 'events', eventData.key);
			await runTransaction(db, async transaction => {
				if ((await transaction.get(eventsRef)).exists()) throw new Error('This event already exists.');
				transaction.set(eventsRef, {...eventData, teams: teamsRes.data, active: true});
			});
			showSnackbar('Event created.');
			router.back();
		} catch (e) {
			showSnackbar(`Failed to create event: ${e}`);
		} finally {
			runInAction(() => {
				this.isCreating = false;
			});
		}
	}

	async setEventActive(eventId: string, active: boolean) {
		if (userStore.isDemo) return;
		try {
			await updateDoc(doc(db, 'events', eventId), {active});
			showSnackbar(active ? 'Event reopened for reports.' : 'Event closed for new reports.');
		} catch (e) {
			showSnackbar(`Failed to update event: ${e}`);
		}
	}
}

const eventsStore = new EventsStore();
export default eventsStore;
