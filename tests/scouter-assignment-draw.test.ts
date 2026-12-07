import {describe, expect, test} from "bun:test";
import {assignmentExportFilename, buildAssignmentExport, drawAssignments, type DrawMatch, type ScoutingSlot} from "../apps/scouter/lib/assignment-draw";

const match = (number: number, status = "queued"): DrawMatch => ({
	id: `qualification-${number}`, matchNumber: String(number), matchType: "qualification", status,
	redTeams: ["4744", "1690", "2910"], blueTeams: ["254", "4414", "2481"],
});
const scouters = Array.from({length: 11}, (_, i) => ({id: `scout-${i}`, name: `Scout ${i}`}));
const seededRandom = (seed: number) => () => {
	seed = (seed * 1664525 + 1013904223) >>> 0;
	return seed / 4294967296;
};
const fixed: ScoutingSlot = {matchNumber: "2", teamNumber: "4744", scouterId: "scout-0", scouterName: "Scout 0"};

describe("scouting assignment draw", () => {
	test("covers every robot, balances work and never double-books a scouter across many draws", () => {
		const matches = Array.from({length: 23}, (_, i) => match(i + 1));
		for (let seed = 1; seed <= 30; seed++) {
			const result = drawAssignments(matches, scouters, [], seededRandom(seed));
			expect(result.assignments).toHaveLength(23 * 6);
			expect(result.unfilledSlots).toBe(0);
			for (const item of matches) {
				const slots = result.assignments.filter(slot => slot.matchNumber === item.matchNumber);
				expect(new Set(slots.map(slot => slot.scouterId)).size).toBe(6);
				expect(new Set(slots.map(slot => slot.teamNumber)).size).toBe(6);
			}
			const counts = result.workloads.map(load => load.total);
			expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
		}
	});

	test("preserves existing assignments, including inactive scouters, and skips playing/finished/practice matches", () => {
		const existing = [fixed, {...fixed, teamNumber: "1690", scouterId: "inactive"}];
		const snapshot = JSON.stringify(existing);
		const result = drawAssignments([match(1, "finished"), match(2), match(3, "playing"), {...match(4), matchType: "practice"}], scouters, existing, seededRandom(3));
		expect(result.assignments).toHaveLength(4);
		expect(result.assignments.every(slot => slot.matchNumber === "2" && !["4744", "1690"].includes(slot.teamNumber) && slot.scouterId !== "scout-0")).toBe(true);
		expect(JSON.stringify(existing)).toBe(snapshot);
		expect(result.workloads[0].total).toBe(1);
	});

	test("reports gaps for small crews and does not bias missing robots to one alliance", () => {
		const robots = new Set<string>();
		for (let seed = 1; seed <= 20; seed++) {
			const result = drawAssignments([match(1)], scouters.slice(0, 2), [], seededRandom(seed));
			expect(result.assignments).toHaveLength(2);
			expect(result.unfilledSlots).toBe(4);
			result.assignments.forEach(slot => robots.add(slot.teamNumber));
		}
		expect(robots.size).toBeGreaterThan(3);
		expect(drawAssignments([match(1)], [], []).unfilledSlots).toBe(6);
	});

	test("only uses the selected scouters and reshuffles without changing input data", () => {
		const matches = [match(5), match(4)];
		const snapshot = JSON.stringify(matches);
		const one = drawAssignments(matches, scouters.slice(1), [], seededRandom(1));
		const two = drawAssignments(matches, scouters.slice(1), [], seededRandom(2));
		expect(one.assignments.some(slot => slot.scouterId === "scout-0")).toBe(false);
		expect(one.assignments).not.toEqual(two.assignments);
		expect(JSON.stringify(matches)).toBe(snapshot);
		expect(one.matches.map(item => item.matchNumber)).toEqual(["4", "5"]);
	});

	test("fully assigned matches generate no changes and duplicate participants do not cause double-booking", () => {
		const full = drawAssignments([match(2)], scouters, []).assignments;
		expect(drawAssignments([match(2)], scouters, full).assignments).toEqual([]);
		const repeated = drawAssignments([match(2)], [scouters[0], scouters[0]], []);
		expect(repeated.assignments).toHaveLength(1);
		expect(repeated.unfilledSlots).toBe(5);
	});
});

describe("assignment files", () => {
	test("text includes event, match order, stations and a personal schedule with Hebrew names", () => {
		const slots = [{...fixed, matchNumber: "10", scouterName: "יובל"}, {...fixed, matchNumber: "2", scouterName: "יובל"}];
		const text = buildAssignmentExport("תחרות", slots, [match(2), match(10)], "txt");
		expect(text).toContain("Scouting assignments — תחרות");
		expect(text.indexOf("Match 2")).toBeLessThan(text.indexOf("Match 10"));
		expect(text).toContain("Red 1 · 4744 — יובל");
		expect(text).toContain("By scouter\r\n\r\nיובל\r\n  Match 2 · 4744 · Red 1");
	});

	test("CSV preserves Hebrew, escapes commas, quotes and newlines, and neutralizes formulas", () => {
		const csv = buildAssignmentExport('תחרות, "A"', [{...fixed, scouterName: '=SUM(1,2)\n"יובל"'}], [match(2)], "csv");
		expect(csv.startsWith("\uFEFF")).toBe(true);
		expect(csv).toContain('"תחרות, ""A"""');
		expect(csv).toContain('"\'=SUM(1,2)\n""יובל"""');
		expect(csv).toContain('"2","Red 1","4744"');
		expect(assignmentExportFilename("2026/test:event", "csv")).toBe("scouting-2026_test_event.csv");
	});
});
