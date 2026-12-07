import {action, computed, makeObservable, observable, runInAction} from "mobx";
import {collection, doc, serverTimestamp, setDoc} from "firebase/firestore";
import {type Subscription} from "rxjs";
import {db} from "@/lib/firebase/firestore";
import {observeCollection} from "@/lib/utilities";
import {observeCachedDoc, type CachedCollectionDoc} from "@/lib/firebase/scoutingCache";
import {UserType} from "@/lib/interfaces/UserType";
import {showSnackbar} from "@ninjas-strategy/ui";
import userStore from "@/lib/stores/userStore";
import {type TeamUser} from "@/lib/stores/teamUsersStore";
import {DEMO_EVENT_ID, DEMO_SCOUT_ID, demoData} from "@/lib/demo/data";

type EventActiveUser = {
	id: string;
	active: boolean;
	team?: number;
	userName?: string;
	userType?: string;
};

type EventActiveUsers = {
	[userId: string]: EventActiveUser;
};

class EventActiveUsersStore {
	isLoading: boolean = false;
	error: string | null = null;
	activeUsers: EventActiveUsers = {};
	private subscription: Subscription | null = null;

	constructor() {
		makeObservable(this, {
			isLoading: observable,
			error: observable,
			activeUsers: observable.ref,
			subscribeForEvent: action.bound,
			unsubscribe: action.bound,
			reset: action.bound,
			applyActiveUsers: action.bound,
			setUserActive: action.bound,
			activeUserIds: computed,
			isCurrentUserActive: computed,
		});
	}

	reset() {
		this.activeUsers = {};
		this.isLoading = false;
		this.error = null;
	}

	applyActiveUsers(docs: CachedCollectionDoc[]) {
		const nextActiveUsers: EventActiveUsers = {};
		for (const activeUserDoc of docs) {
			const data = activeUserDoc.data();
			nextActiveUsers[activeUserDoc.id] = {
				id: activeUserDoc.id,
				active: data.active === true,
				team: data.team,
				userName: data.user_name,
				userType: data.user_type,
			};
		}
		this.activeUsers = nextActiveUsers;
		this.isLoading = false;
		this.error = null;
	}

	subscribeForEvent(eventId: string) {
		this.unsubscribe();

		if (!eventId) {
			this.reset();
			return;
		}

		const uid = userStore.user?.uid;
		if (userStore.isDemo) {
			if (eventId !== DEMO_EVENT_ID) return;
			this.subscription = demoData.observe("activeUsers").subscribe(docs => runInAction(() => this.applyActiveUsers(docs)));
			return;
		}
		if (!uid || eventId === DEMO_EVENT_ID) return;
		this.isLoading = true;
		if (uid && userStore.userData?.type === UserType.SCOUTER) {
			this.subscription = observeCachedDoc(doc(db, 'events', eventId, 'activeUsers', uid), uid).subscribe({
				next: snapshot => runInAction(() => {
					const data = snapshot.data();
					this.activeUsers = data ? {[uid]: {id: uid, active: data.active === true}} : {};
					this.isLoading = false;
				}),
				error: error => {
					showSnackbar(`Failed to load event access: ${error.message}`);
					runInAction(() => {
						this.reset();
						this.error = error.message;
					});
				},
			});
			return;
		}
		this.subscription = observeCollection(collection(db, 'events', eventId, 'activeUsers')).subscribe({
			next: activeUsers => {
				runInAction(() => this.applyActiveUsers(activeUsers));
			},
			error: error => {
				showSnackbar(`Failed to load event users: ${error.message}`);
				runInAction(() => {
					this.reset();
					this.error = error.message;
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

	async setUserActive(eventId: string, user: TeamUser, active: boolean): Promise<boolean> {
		if (userStore.isDemo) {
			if (eventId !== DEMO_EVENT_ID) return false;
			demoData.setActiveUser(user.id, active);
			return true;
		}
		if (eventId === DEMO_EVENT_ID || !userStore.user || !userStore.isAdmin
			|| (!userStore.isAppAdmin && user.team !== userStore.userData?.team)) return false;
		try {
			await setDoc(doc(db, 'events', eventId, 'activeUsers', user.id), {
				active,
				team: user.team,
				user_name: user.name,
				user_type: user.type,
				updated_by: userStore.user?.uid,
				updated_at: serverTimestamp(),
			}, {merge: true});
			return true;
		} catch (e) {
			showSnackbar(`Failed to update event user: ${e}`);
			return false;
		}
	}

	get activeUserIds() {
		return Object.values(this.activeUsers)
			.filter(user => user.active)
			.map(user => user.id);
	}

	get isCurrentUserActive() {
		const userId = userStore.isDemo ? DEMO_SCOUT_ID : userStore.user?.uid;
		return !!userId && this.activeUsers[userId]?.active === true;
	}
}

const eventActiveUsersStore = new EventActiveUsersStore();
export default eventActiveUsersStore;
