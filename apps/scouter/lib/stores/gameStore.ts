import {action, makeObservable, observable, runInAction} from "mobx";
import {OfflineQueue} from "@/lib/OfflineQueue";
import {showSnackbar} from "@ninjas-strategy/ui";
import userStore from "@/lib/stores/userStore";
import {matchDraftStorage} from "@/lib/firebase/matchDraftStorage";
import type {MatchDraft} from "@/lib/matchDraft";
import {games, initGameData} from "@ninjas-strategy/frc-games";
import {DEMO_EVENT_ID, DEMO_YEAR, demoData} from "@/lib/demo/data";


export const MAX_TEAM_NUMBER = 20000;
export const MAX_QUALIFICATION_MATCH_NUMBER = 150;
export type MatchType = "qualification" | "practice";

export const isValidNumber = (value: string | number, max: number) => Number.isInteger(Number(value)) && Number(value) > 0 && Number(value) <= max;

class GameStore {
	data: Record<string, any> = {};
	isSubmitting = false;
	isOpening = false;
	private draftId = "";
	private warnedDraftSave = false;
	hasDraft = false;
	draftEventId = "";
	draftOwnerId = "";

	teamNumber: string = '';
	gameNumber: string = '';
	matchType: MatchType = "qualification";
	year: number = new Date().getFullYear();

	constructor() {
		makeObservable(this, {
			data: observable,
			isSubmitting: observable,
			isOpening: observable,
			hasDraft: observable,
			draftEventId: observable,
			draftOwnerId: observable,
			teamNumber: observable,
			gameNumber: observable,
			matchType: observable,
			year: observable,
			reset: action,
			startGame: action.bound,
			updateValue: action.bound,
			submitToFirebase: action.bound,
		});
	}

	reset() {
		const draft = this.getDraft();
		if (draft && draft.eventId !== DEMO_EVENT_ID) {
			void matchDraftStorage.remove(draft).catch(() => showSnackbar('Could not clear the saved match draft.'));
		}
		this.draftId = "";
		this.hasDraft = false;
		this.draftEventId = this.draftOwnerId = "";
		this.data = initGameData(this.year);
		this.teamNumber = this.gameNumber = '';
		this.matchType = "qualification";
	}

	private getDraft(): MatchDraft | null {
		if (!this.draftId || !this.hasDraft) return null;
		return {
			id: this.draftId,
			ownerId: this.draftOwnerId,
			eventId: this.draftEventId,
			teamNumber: this.teamNumber,
			gameNumber: this.gameNumber,
			year: this.year,
			matchType: this.matchType,
			data: this.data,
		};
	}

	async startGame(eventId: string, teamNumber: string, gameNumber: string, year: number, matchType: MatchType = "qualification") {
		if (this.isOpening || this.isSubmitting) return false;
		const ownerId = userStore.sessionId;
		const isDemo = userStore.isDemo;
		if (!ownerId || !games[year] || (isDemo ? eventId !== DEMO_EVENT_ID || year !== DEMO_YEAR || !demoData.isTeam(teamNumber) : eventId === DEMO_EVENT_ID)) return false;
		this.isOpening = true;
		try {
			const proposed: MatchDraft = {
				id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
				ownerId, eventId, teamNumber, gameNumber, year, matchType,
				data: initGameData(year),
			};
			const draft = isDemo ? proposed : await matchDraftStorage.begin(proposed);
			if (userStore.sessionId !== ownerId) return false;
			runInAction(() => {
				this.hasDraft = true;
				this.draftId = draft.id;
				this.draftEventId = draft.eventId;
				this.draftOwnerId = draft.ownerId;
				this.data = {...initGameData(draft.year), ...draft.data};
				this.teamNumber = draft.teamNumber;
				this.gameNumber = draft.gameNumber;
				this.matchType = draft.matchType;
				this.year = draft.year;
				this.warnedDraftSave = false;
			});
			return true;
		} catch (error) {
			showSnackbar(error instanceof Error ? error.message : 'Could not open saved match draft.');
			return false;
		} finally {
			runInAction(() => {
				this.isOpening = false;
			});
		}
	}

	updateValue(field: string, value: any) {
		if (this.isSubmitting) return;
		this.data[field] = value;
		const draft = this.getDraft();
		if (draft && draft.eventId !== DEMO_EVENT_ID && draft.ownerId === userStore.sessionId) {
			void matchDraftStorage.save(draft).catch(() => {
				if (!this.warnedDraftSave) {
					this.warnedDraftSave = true;
					showSnackbar('Could not autosave this draft. Keep the app open and submit before leaving.');
				}
			});
		}
	}

	async persistDraft(): Promise<boolean> {
		const draft = this.getDraft();
		if (!draft || draft.eventId === DEMO_EVENT_ID || draft.ownerId !== userStore.sessionId) return false;
		try {
			await matchDraftStorage.save(draft);
			return true;
		} catch {
			showSnackbar('Could not save your draft. Keep scouting or submit the report before leaving.');
			return false;
		}
	}

	async submitToFirebase(eventId: string): Promise<boolean> {
		if (this.isSubmitting) return false;
		if (!this.hasDraft || !eventId || this.draftEventId !== eventId || this.draftOwnerId !== userStore.sessionId || !games[this.year] ||
			!isValidNumber(this.teamNumber, MAX_TEAM_NUMBER) ||
			!isValidNumber(this.gameNumber, MAX_QUALIFICATION_MATCH_NUMBER)) {
			showSnackbar('Invalid team, event or match number.');
			return false;
		}
		if (userStore.isDemo) {
			if (eventId !== DEMO_EVENT_ID || !demoData.isTeam(this.teamNumber)) return false;
			demoData.saveGame(this.teamNumber, this.draftId, {...this.data, team_number: Number(this.teamNumber), game_number: Number(this.gameNumber), match_type: this.matchType});
			showSnackbar('Demo report saved locally. No real data was uploaded.');
			this.reset();
			return true;
		}
		const user = userStore.user;
		if (!user || eventId === DEMO_EVENT_ID) {
			showSnackbar('Sign in before submitting your report.');
			return false;
		}

		this.isSubmitting = true;
		try {
			await OfflineQueue.saveUnsentGameData({
				...this.data,
				type: 'game',
				match_type: this.matchType,
				team_number: Number(this.teamNumber),
				game_number: Number(this.gameNumber),
				scouter_id: user.uid,
				eventId,
			}, this.draftId);
			const draft = this.getDraft();
			if (draft) await matchDraftStorage.remove(draft).catch(() => {
				showSnackbar('Report saved, but the old draft could not be cleared.');
			});
			showSnackbar('Report saved on this device. Upload will happen automatically.');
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

const store = new GameStore();
export default store;
