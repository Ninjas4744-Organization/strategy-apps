import {BehaviorSubject, distinctUntilChanged, map} from "rxjs";
import {initGameData, initPitData} from "@ninjas-strategy/frc-games";
import {UserType} from "../interfaces/UserType";

export const DEMO_EVENT_ID = "2026-local-demo";
export const DEMO_YEAR = 2026;
export const DEMO_SCOUT_ID = "demo-scout-1";
export const DEMO_TEAM = 4744;
const teamNumbers = [4744, 2910, 2481, 4414, 1678, 1690];

// Team numbers match the robot models used in the training video.
// These are entirely synthetic sample observations, not exported competition
// data or Firebase users. All edits live only in the current demo session.
export type DemoDocument = Record<string, unknown>;
type Documents = Record<string, DemoDocument>;
type DemoState = {
	events: Documents;
	teams: Documents;
	matches: Documents;
	users: Documents;
	activeUsers: Documents;
	assignments: Documents;
	pit: Documents;
	games: Record<string, Documents>;
	practiceGames: Record<string, Documents>;
};
type CollectionName = Exclude<keyof DemoState, "games" | "practiceGames">;
const documentList = (documents: Documents) => Object.entries(documents).map(([id, data]) => ({id, data: () => data}));

function initialData(): DemoState {
	const now = Date.now();
	const startDate = new Date(now - 86400000).toISOString().slice(0, 10);
	const endDate = new Date(now + 86400000).toISOString().slice(0, 10);
	const users = Object.fromEntries(["You (Demo Scout)", "Demo Scout 2", "Demo Scout 3", "Demo Scout 4", "Demo Scout 5", "Demo Scout 6"].map((name, i) => [
		`demo-scout-${i + 1}`, {name, team: DEMO_TEAM, type: UserType.SCOUTER},
	]));
	const matches: Documents = {};
	for (const type of ["qualification", "practice"] as const) {
		for (let number = 1; number <= (type === "qualification" ? 5 : 2); number++) {
			const rotation = type === "qualification" && number === 4 ? 0 : number - 1;
			const rotated = teamNumbers.map((_, index) => String(teamNumbers[(index + rotation) % teamNumbers.length]));
			matches[`${type}-${number}`] = {
				label: `${type === "qualification" ? "Qualification" : "Practice"} ${number}`,
				match_number: String(number), match_type: type,
				status: type === "qualification" && number >= 4 ? "queued" : "finished",
				red_teams: rotated.slice(0, 3), blue_teams: rotated.slice(3), source: "demo",
			};
		}
	}
	return {
		events: {[DEMO_EVENT_ID]: {event_code: "demo", year: DEMO_YEAR, name: "REBUILT Demo Event", start_date: startDate, end_date: endDate, country: "Israel", teams: teamNumbers.map(n => `frc${n}`), active: true}},
		teams: Object.fromEntries(teamNumbers.map(n => [String(n), {team_number: n}])),
		matches, users,
		activeUsers: Object.fromEntries(Object.entries(users).map(([id, user]) => [id, {active: true, team: user.team, user_name: user.name, user_type: user.type}])),
		assignments: {"match-4-team-4744": {owning_team: DEMO_TEAM, match_number: "4", team_number: String(DEMO_TEAM), scouter_id: DEMO_SCOUT_ID, scouter_name: users[DEMO_SCOUT_ID].name}},
		pit: Object.fromEntries(teamNumbers.map((n, i) => [String(n), {
			...initPitData(DEMO_YEAR), max_ball_capacity: 8 + i * 2, goes_under_the_trench: i % 2 === 0,
			goes_over_the_bump: true, has_auto: true, can_climb_at_all: true, can_climb_in_auto: i % 2 === 0,
			defense_notes: "Sample observations for demonstration only.",
		}])),
		games: Object.fromEntries(teamNumbers.map((n, i) => [String(n), Object.fromEntries([1, 2, 3].map(match => [`sample-${match}`, {
			...initGameData(DEMO_YEAR), team_number: n, game_number: match, match_type: "qualification",
			won_auto: (i + match) % 2 === 0, autonomous_climb: i % 2 === 0,
			autonomous_fuel_scored: [{batchNumber: 0, pageNumber: 0, shotPct: 50 + i * 10, missCount: 1}],
			teleop_fuel_scored: [{batchNumber: 0, pageNumber: 1, shotPct: 75, missCount: match % 2}],
			teleop_fuel_passed: i * 3 + match, endgame_fuel_scored: [{batchNumber: 0, pageNumber: 6, shotPct: 50, missCount: 0}],
			traversal_level: ["Level 1", "Level 2", "Level 3"][i % 3],
		}]))])),
		practiceGames: {},
	};
}

export class DemoData {
	private readonly state = new BehaviorSubject(initialData());

	reset() {
		this.state.next(initialData());
	}

	observe(name: CollectionName) {
		return this.state.pipe(map(state => state[name]), distinctUntilChanged(), map(documentList));
	}

	observeTeam(teamNumber: string) {
		return this.state.pipe(map(state => ({games: state.games[teamNumber] ?? {}, pit: state.pit[teamNumber] ?? {}})),
			distinctUntilChanged((a, b) => a.games === b.games && a.pit === b.pit),
			map(value => ({games: documentList(value.games), pit: value.pit})));
	}

	getPit(teamNumber: string) {
		return {...this.state.value.pit[teamNumber]};
	}
	isTeam(teamNumber: string) {
		return Object.hasOwn(this.state.value.teams, teamNumber);
	}

	setAssignment(id: string, data: DemoDocument | null) {
		const assignments = {...this.state.value.assignments};
		if (data === null) delete assignments[id];
		else assignments[id] = {...assignments[id], ...data};
		this.state.next({...this.state.value, assignments});
	}

	setActiveUser(id: string, active: boolean) {
		const state = this.state.value;
		if (!state.users[id]) return;
		this.state.next({...state, activeUsers: {...state.activeUsers, [id]: {...state.activeUsers[id], active}}});
	}

	savePit(teamNumber: string, data: DemoDocument) {
		if (!this.isTeam(teamNumber)) return;
		const state = this.state.value;
		this.state.next({...state, pit: {...state.pit, [teamNumber]: {...state.pit[teamNumber], ...data}}});
	}

	saveGame(teamNumber: string, id: string, data: DemoDocument) {
		if (!this.isTeam(teamNumber)) return;
		const state = this.state.value;
		const collection = data.match_type === "practice" ? "practiceGames" : "games";
		this.state.next({...state, [collection]: {...state[collection], [teamNumber]: {...state[collection][teamNumber], [id]: JSON.parse(JSON.stringify(data))}}});
	}
}

export const demoData = new DemoData();
