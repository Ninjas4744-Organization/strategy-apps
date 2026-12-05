import {describe, expect, test} from "bun:test";
import {firstValueFrom} from "rxjs";
import {DemoData, DEMO_EVENT_ID, DEMO_SCOUT_ID, DEMO_YEAR} from "../apps/scouter/lib/demo/data";
import {Game, games, initGameData} from "../packages/frc-games";

describe("account-free sample competition", () => {
	test("includes coherent event, schedule, roster and sample analytics", async () => {
		const demo = new DemoData();
		const [event] = await firstValueFrom(demo.observe("events"));
		expect(event.id).toBe(DEMO_EVENT_ID);
		expect(event.data().year).toBe(DEMO_YEAR);
		const teamIds = (await firstValueFrom(demo.observe("teams"))).map(doc => doc.id);
		expect(teamIds.length).toBe(6);
		expect([...event.data().teams].sort()).toEqual(teamIds.map(id => `frc${id}`).sort());
		const matches = await firstValueFrom(demo.observe("matches"));
		expect(matches.filter(match => match.data().match_type === "qualification")).toHaveLength(5);
		expect(matches.filter(match => match.data().match_type === "practice")).toHaveLength(2);
		for (const match of matches) expect([...match.data().red_teams, ...match.data().blue_teams].sort()).toEqual([...teamIds].sort());
		const users = await firstValueFrom(demo.observe("users"));
		expect(users.some(user => user.id === DEMO_SCOUT_ID)).toBe(true);
		for (const id of teamIds) {
			const data = await firstValueFrom(demo.observeTeam(id));
			expect(data.games).toHaveLength(3);
			for (const report of data.games) expect(new Game(games[DEMO_YEAR], {...data.pit, ...report.data()}).totalScore).toBeGreaterThan(0);
		}
	});

	test("assignment and access changes update local subscriptions and reset for a new session", async () => {
		const demo = new DemoData();
		let assignments: {id: string; data: () => Record<string, any>}[] = [];
		const subscription = demo.observe("assignments").subscribe(value => { assignments = value; });
		demo.setAssignment("match-5-team-2910", {scouter_id: DEMO_SCOUT_ID, match_number: "5", team_number: "2910"});
		expect(assignments).toHaveLength(2);
		demo.setAssignment("match-5-team-2910", {scouter_id: "demo-scout-2"});
		expect(assignments.find(doc => doc.id === "match-5-team-2910")?.data().scouter_id).toBe("demo-scout-2");
		demo.setActiveUser(DEMO_SCOUT_ID, false);
		expect((await firstValueFrom(demo.observe("activeUsers"))).find(doc => doc.id === DEMO_SCOUT_ID)?.data().active).toBe(false);
		demo.setAssignment("match-5-team-2910", null);
		expect(assignments).toHaveLength(1);
		demo.reset();
		expect((await firstValueFrom(demo.observe("activeUsers"))).find(doc => doc.id === DEMO_SCOUT_ID)?.data().active).toBe(true);
		subscription.unsubscribe();
	});

	test("demo match and pit submissions update sample analytics, not real or practice data", async () => {
		const demo = new DemoData();
		const initial = demo.getPit("4744");
		demo.savePit("4744", {max_ball_capacity: 42});
		expect(demo.getPit("4744").max_ball_capacity).toBe(42);
		demo.saveGame("4744", "local-report", {...initGameData(DEMO_YEAR), team_number: 4744, game_number: 4, match_type: "qualification"});
		demo.saveGame("4744", "local-practice", {...initGameData(DEMO_YEAR), team_number: 4744, game_number: 1, match_type: "practice"});
		demo.saveGame("9999", "unrelated", {match_type: "qualification"});
		const result = await firstValueFrom(demo.observeTeam("4744"));
		expect(result.games).toHaveLength(4);
		expect(result.games.some(doc => doc.id === "local-report")).toBe(true);
		expect(result.pit.max_ball_capacity).toBe(42);
		expect((await firstValueFrom(demo.observeTeam("9999"))).games).toEqual([]);
		demo.reset();
		expect(demo.getPit("4744")).toEqual(initial);
		expect((await firstValueFrom(demo.observeTeam("4744"))).games).toHaveLength(3);
	});
});
