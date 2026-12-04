import {action, makeObservable, observable, runInAction} from "mobx";
import {games, initPitData} from "@ninjas-strategy/frc-games";
import {showSnackbar} from "@ninjas-strategy/ui";
import {doc, getDocFromServer} from "firebase/firestore";
import {db} from "@/lib/firebase/firestore";
import userStore from "@/lib/stores/userStore";
import {OfflineQueue} from "@/lib/OfflineQueue";
import {isValidNumber, MAX_TEAM_NUMBER} from "./gameStore";

class PitStore {
	data: Record<string, any> = {};
	year: number = new Date().getFullYear();
	isLoading: boolean = false;
	isSubmitting = false;
	hasDraft = false;
	draftEventId = "";
	draftTeamNumber = "";
	draftOwnerId = "";
	loadError = "";
	private loadGeneration = 0;

	constructor() {
		makeObservable(this, {
			data: observable,
			year: observable,
			isLoading: observable,
			isSubmitting: observable,
			hasDraft: observable,
			draftEventId: observable,
			draftTeamNumber: observable,
			draftOwnerId: observable,
			loadError: observable,
			reset: action,
			startPit: action.bound,
			loadFromFirebase: action.bound,
			updateValue: action.bound,
			submitToFirebase: action.bound,
		});
	}

	reset() {
		this.hasDraft = false;
		this.draftEventId = this.draftTeamNumber = this.draftOwnerId = "";
		this.loadGeneration++;
		this.data = initPitData(this.year);
	}

	startPit(year: number, eventId: string, teamNumber: string) {
		this.hasDraft = true;
		this.draftEventId = eventId;
		this.draftTeamNumber = teamNumber;
		this.draftOwnerId = userStore.user?.uid ?? "";
		this.loadError = "";
		this.loadGeneration++;
		this.isLoading = false;
		this.data = initPitData(year);
		this.year = year;
	}

	async loadFromFirebase(teamNumber: string, eventId: string, year: number) {
		this.startPit(year, eventId, teamNumber);
		const generation = this.loadGeneration;
		this.isLoading = true;

		try {
			const teamRef = doc(db, 'events', eventId, 'pit', teamNumber);
			const teamSnap = await getDocFromServer(teamRef);
			if (generation !== this.loadGeneration) return;
			// Keep only configured form fields, never copy report metadata into a new report.
			const fields = initPitData(year);
			const existing = teamSnap.data() ?? {};
			const data = Object.fromEntries(Object.keys(fields).filter(key => key in existing).map(key => [key, existing[key]]));
			runInAction(() => {
				this.data = {...fields, ...data};
			});
		} catch (e) {
			console.warn('Failed to load pit report', e);
			if (generation === this.loadGeneration) runInAction(() => {
				this.loadError = 'Could not load the existing pit report. Retry when connected.';
				this.hasDraft = false;
			});
		} finally {
			if (generation === this.loadGeneration) runInAction(() => {
				this.isLoading = false;
			});
		}
	}

	updateValue(field: string, value: any) {
		if (!this.isSubmitting) this.data[field] = value;
	}

	async submitToFirebase(teamNumber: string, eventId: string): Promise<boolean> {
		if (this.isSubmitting || this.isLoading || this.loadError) return false;
		if (!this.hasDraft || this.draftEventId !== eventId || this.draftTeamNumber !== teamNumber || this.draftOwnerId !== userStore.user?.uid || !isValidNumber(teamNumber, MAX_TEAM_NUMBER) || !eventId || !games[this.year]?.pitScoutingAttributes) {
			showSnackbar('Invalid team or event.');
			return false;
		}
		const user = userStore.user;
		if (!user) {
			showSnackbar('Sign in before submitting your report.');
			return false;
		}
		if (user.isAnonymous) {
			showSnackbar('Demo report complete. No real data was uploaded.');
			this.reset();
			return true;
		}
		const attributes = games[this.year]?.pitScoutingAttributes ?? {};
		const data: Record<string, unknown> = {};
		for (const field of Object.values(attributes)) {
			const value = this.data[field.id];
			if (value === undefined || value === null || value === '') continue;
			if (field.type === 'number') {
				if (!Number.isFinite(Number(value)) || Number(value) < 0) {
					showSnackbar('Enter a valid non-negative number for ' + field.title);
					return false;
				}
				data[field.id] = Number(value);
			} else {
				data[field.id] = value;
			}
		}
		this.isSubmitting = true;
		try {
			await OfflineQueue.saveUnsentGameData({
				...data,
				type: 'pit',
				team_number: Number(teamNumber),
				eventId,
				scouter_id: user.uid,
			});
			showSnackbar('Pit report saved on this device. Upload will happen automatically.');
			this.reset();
			return true;
		} catch (e) {
			showSnackbar(e instanceof Error ? e.message : 'Could not save report. Please retry.');
			return false;
		} finally {
			runInAction(() => {
				this.isSubmitting = false;
			});
		}
	}
}

const store = new PitStore();
export default store;
