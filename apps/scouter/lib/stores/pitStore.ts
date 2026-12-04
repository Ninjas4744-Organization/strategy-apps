import {action, makeObservable, observable, runInAction} from "mobx";
import {games, initPitData} from "@ninjas-strategy/frc-games";
import {showSnackbar} from "@ninjas-strategy/ui";
import {doc, getDocFromServer} from "firebase/firestore";
import {db} from "@/lib/firebase/firestore";
import userStore from "@/lib/stores/userStore";
import {OfflineQueue} from "@/lib/OfflineQueue";
import {pitDraftStorage} from "@/lib/firebase/matchDraftStorage";
import type {PitDraft} from "@/lib/matchDraft";
import {isValidNumber, MAX_TEAM_NUMBER} from "./gameStore";
import {DEMO_EVENT_ID, DEMO_YEAR, demoData} from "@/lib/demo/data";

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
	private draftId = "";
	private warnedDraftSave = false;
	isOpening = false;

	constructor() {
		makeObservable(this, {
			data: observable,
			year: observable,
			isLoading: observable,
			isSubmitting: observable,
			isOpening: observable,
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
		const draft = this.getDraft();
		if (draft) void pitDraftStorage.remove(draft).catch(() => showSnackbar('Could not clear the saved pit draft.'));
		this.draftId = "";
		this.hasDraft = false;
		this.draftEventId = this.draftTeamNumber = this.draftOwnerId = "";
		this.loadGeneration++;
		this.data = initPitData(this.year);
	}

	private initializePit(year: number, eventId: string, teamNumber: string) {
		this.draftId = "";
		this.hasDraft = true;
		this.draftEventId = eventId;
		this.draftTeamNumber = teamNumber;
		this.draftOwnerId = userStore.sessionId ?? "";
		this.loadError = "";
		this.loadGeneration++;
		this.isLoading = false;
		this.data = initPitData(year);
		this.year = year;
	}

	private getDraft(): PitDraft | null {
		if (!this.draftId || !this.hasDraft) return null;
		return {id: this.draftId, ownerId: this.draftOwnerId, eventId: this.draftEventId,
			teamNumber: this.draftTeamNumber, year: this.year, data: this.data};
	}

	async startPit(year: number, eventId: string, teamNumber: string) {
		const ownerId = userStore.sessionId;
		const isDemo = userStore.isDemo;
		if (!ownerId || this.isOpening || this.isSubmitting || !games[year]?.pitScoutingAttributes || (isDemo ? eventId !== DEMO_EVENT_ID || year !== DEMO_YEAR || !demoData.isTeam(teamNumber) : eventId === DEMO_EVENT_ID)) return false;
		this.isOpening = true;
		try {
			const proposed: PitDraft = {
				id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
				ownerId, eventId, teamNumber, year, data: initPitData(year),
			};
			const draft = isDemo ? proposed : await pitDraftStorage.begin(proposed);
			if (userStore.sessionId !== ownerId) return false;
			runInAction(() => {
				this.initializePit(year, eventId, teamNumber);
				this.data = {...initPitData(year), ...draft.data};
				this.draftId = isDemo ? "" : draft.id;
				this.warnedDraftSave = false;
			});
			return true;
		} catch (error) {
			showSnackbar(error instanceof Error ? error.message : 'Could not open saved pit draft.');
			return false;
		} finally {
			runInAction(() => {
				this.isOpening = false;
			});
		}
	}

	async persistDraft() {
		const draft = this.getDraft();
		if (!draft) return false;
		try {
			await pitDraftStorage.save(draft);
			return true;
		} catch {
			showSnackbar('Could not save your pit draft. Keep the form open.');
			return false;
		}
	}

	async loadFromFirebase(teamNumber: string, eventId: string, year: number) {
		this.initializePit(year, eventId, teamNumber);
		if (userStore.isDemo) {
			if (eventId !== DEMO_EVENT_ID || !demoData.isTeam(teamNumber)) {
				this.loadError = 'Demo team not found.';
				this.hasDraft = false;
				return;
			}
			this.data = {...initPitData(year), ...demoData.getPit(teamNumber)};
			return;
		}
		if (!userStore.user || eventId === DEMO_EVENT_ID) {
			this.loadError = 'Team or event unavailable.';
			this.hasDraft = false;
			return;
		}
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
		if (this.isSubmitting) return;
		this.data[field] = value;
		const draft = this.getDraft();
		if (draft) void pitDraftStorage.save(draft).catch(() => {
			if (!this.warnedDraftSave) {
				this.warnedDraftSave = true;
				showSnackbar('Could not autosave this pit draft. Keep the app open until submitted.');
			}
		});
	}

	async submitToFirebase(teamNumber: string, eventId: string): Promise<boolean> {
		if (this.isSubmitting || this.isLoading || this.loadError) return false;
		if (!this.hasDraft || this.draftEventId !== eventId || this.draftTeamNumber !== teamNumber || this.draftOwnerId !== userStore.sessionId || !isValidNumber(teamNumber, MAX_TEAM_NUMBER) || !eventId || !games[this.year]?.pitScoutingAttributes) {
			showSnackbar('Invalid team or event.');
			return false;
		}
		const user = userStore.user;
		if (!user && !userStore.isDemo) {
			showSnackbar('Sign in before submitting your report.');
			return false;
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
		if (userStore.isDemo) {
			if (eventId !== DEMO_EVENT_ID || !demoData.isTeam(teamNumber)) return false;
			demoData.savePit(teamNumber, data);
			showSnackbar('Demo pit report saved locally. No real data was uploaded.');
			this.reset();
			return true;
		}
		if (!user || eventId === DEMO_EVENT_ID) return false;
		this.isSubmitting = true;
		try {
			await OfflineQueue.saveUnsentGameData({
				...data,
				type: 'pit',
				team_number: Number(teamNumber),
				eventId,
				scouter_id: user.uid,
			}, this.draftId || undefined);
			const draft = this.getDraft();
			if (draft) await pitDraftStorage.remove(draft).catch(() => showSnackbar("Report saved, but the old draft could not be cleared."));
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
