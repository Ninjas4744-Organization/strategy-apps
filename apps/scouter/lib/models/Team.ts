import {Game} from './Game';
import {Model} from '@/lib/interfaces/Model';
import {collection, doc} from "firebase/firestore";
import {db} from "@/lib/firebase/firestore";
import {action, makeObservable, observable, runInAction} from "mobx";
import {games, getHopperCapacity, Team as TeamCalculation} from "@ninjas-strategy/frc-games";
import {combineLatest, type Subscription} from "rxjs";
import {observeCollection, observeDoc} from "@/lib/utilities";
import {showSnackbar} from "@ninjas-strategy/ui";
import {DEMO_EVENT_ID, demoData} from "@/lib/demo/data";
import userStore from "@/lib/stores/userStore";
import {saveTeamHopperCapacity} from "@/lib/firebase/teamCapacity";

export class Team extends TeamCalculation implements Model {
	games: Game[] = [];
	pitData: Record<string, any> = {};
	isLoading: boolean = false;
	private subscription: Subscription | null = null;
	private subscribers = 0;

	constructor(
		public id: string,
		public eventId: string,
		public eventYear: number,
		public teamNumber: number,
	) {
		super(games[eventYear]);
		makeObservable(this, {
			games: observable.ref,
			pitData: observable.ref,
			isLoading: observable,
			subscribe: action.bound,
			unsubscribe: action.bound,
		});
	}

	static fromMap(id: string, eventId: string, eventYear: number, data: Record<string, any>): Team {
		// Handle team_number as either string or int
		let teamNumber = 0;
		const teamNumberData = data['team_number'];
		if (teamNumberData !== null && teamNumberData !== undefined) {
			if (typeof teamNumberData === 'number') {
				teamNumber = teamNumberData;
			} else if (typeof teamNumberData === 'string') {
				teamNumber = parseInt(teamNumberData) || 0;
			}
		}

		return new Team(id, eventId, eventYear, teamNumber);
	}

	toMap(): Record<string, any> {
		return {
			event_id: this.eventId,
			event_year: this.eventYear,
			team_number: this.teamNumber,
		};
	}

	async saveHopperCapacity(value: string) {
		const capacity = getHopperCapacity(value);
		if (capacity === undefined || !Number.isSafeInteger(capacity)) throw new Error('Enter a positive whole number for hopper capacity.');
		if (this.eventYear !== 2026) throw new Error('Hopper capacity is only used in REBUILT.');
		if (userStore.isDemo) {
			if (this.eventId !== DEMO_EVENT_ID || !demoData.isTeam(this.id)) throw new Error('Demo team unavailable.');
			demoData.savePit(this.id, {...demoData.getPit(this.id), max_ball_capacity: capacity});
			return;
		}
		if (!userStore.user || this.eventId === DEMO_EVENT_ID) throw new Error('Sign in before saving hopper capacity.');
		await saveTeamHopperCapacity(db, this.eventId, this.id, capacity, userStore.user.uid);
	}

	subscribe() {
		this.subscribers++;
		if (this.subscription) return;
		if (this.eventId === DEMO_EVENT_ID) {
			this.subscription = demoData.observeTeam(this.id).subscribe(data => runInAction(() => {
				this.pitData = data.pit;
				this.games = data.games.map(report => Game.fromMap(report.id, games[this.eventYear], {...data.pit, ...report.data()}))
					.sort((a, b) => Number(a.gameNumber) - Number(b.gameNumber));
				this.isLoading = false;
			}));
			return;
		}
		if (userStore.isDemo || !userStore.user) return;

		const gamesRef = collection(db, 'events', this.eventId, 'teams', this.id, 'games');
		const pitRef = doc(db, 'events', this.eventId, 'pit', this.id);

		const gamesObserver = observeCollection(gamesRef);
		const pitObserver = observeDoc(pitRef);

		this.isLoading = true;
		const listener = combineLatest([gamesObserver, pitObserver]);
		this.subscription = listener.subscribe({next: ([gamesSnapshot, pitSnapshot]) => {
			const pitData = pitSnapshot.data() || {};
			runInAction(() => {
				this.pitData = pitData;
				this.games = gamesSnapshot.map(game => {
					try {
						const gameData = game.data();
						return Game.fromMap(game.id, games[this.eventYear], {
							...pitData,
							...gameData
						});
					} catch (e) {
						showSnackbar('Error loading game');
						return Game.fromMap(game.id, games[this.eventYear], {});
					}
				}).sort((a, b) => Number(a.gameNumber) - Number(b.gameNumber));
				this.isLoading = false;
			});
		}, error: error => {
			console.warn('Failed to load team reports', error);
			runInAction(() => {
				this.isLoading = false;
			});
		}});
	}

	unsubscribe() {
		this.subscribers = Math.max(0, this.subscribers - 1);
		if (this.subscribers > 0) return;
		this.isLoading = false;
		if (this.subscription) {
			this.subscription.unsubscribe();
			this.subscription = null;
		}
	}
}
