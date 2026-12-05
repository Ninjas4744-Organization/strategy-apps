import {describe, expect, test} from "bun:test";
import {Game, Team, games, getFuelShootingStats, getHopperCapacity, initGameData, initPitData} from "../packages/frc-games";
import {appendBatch, batchesOnPage, removeBatch, updateBatch} from "../packages/ui/game_form/game_field/fields/shooterBatches";

describe('scouting form and scoring', () => {
	test('every supported season initializes valid finite score data', () => {
		for (const [year, game] of Object.entries(games)) {
			const data = initGameData(Number(year));
			expect(new Game(game, data).totalScore).toBe(0);
			expect(Number.isFinite(new Game(game, {}).totalScore)).toBe(true);
			expect(Object.keys(data)).not.toContain('undefined');
		}
	});

	test('all pages reference valid sections, including both 2026 hub states', () => {
		for (const [year, game] of Object.entries(games)) {
			for (const won_auto of [false, true]) {
				for (const page of game.pages) {
					for (const section of page.sections({...initGameData(Number(year)), won_auto})) {
						expect(game.sections[section]).toBeDefined();
						expect(Object.keys(game.sections[section]!.fields).length).toBeGreaterThan(0);
					}
				}
			}
		}
	});

	test('2026 batch, adder, pit and enum defaults match their input types', () => {
		const data = initGameData(2026);
		expect(data.autonomous_fuel_scored).toEqual([]);
		expect(data.teleop_fuel_passed).toBe(0);
		expect(data.won_auto).toBe(false);
		expect(data.traversal_level).toBe('None');
		expect(initPitData(2026).max_ball_capacity).toBe('');
		expect(initPitData(2026).defense_notes).toBe('');
	});

	test('editing batches in different shifts preserves every other shift', () => {
		const first = appendBatch([], 1);
		const second = appendBatch(first.batches, 2);
		const updated = updateBatch(second.batches, 2, second.batchNumber, {shotPct: 75, missCount: 1});
		expect(batchesOnPage(updated, 1)).toEqual(first.batches);
		expect(batchesOnPage(updated, 2)[0]?.shotPct).toBe(75);
		expect(removeBatch(updated, 2, 0)).toEqual(first.batches);
	});

	test('batch IDs remain unique after deleting a batch', () => {
		let batches = appendBatch([], 1).batches;
		batches = appendBatch(batches, 1).batches;
		batches = removeBatch(batches, 1, 0);
		const next = appendBatch(batches, 1);
		expect(next.batches.map(batch => batch.batchNumber)).toEqual([1, 2]);
	});

	test('2026 traversal and fuel contribute to the same total without negative fuel', () => {
		const data = {...initGameData(2026), max_ball_capacity: 10, autonomous_climb: true, traversal_level: 'Level 2',
			autonomous_fuel_scored: [{shotPct: 100, missCount: 2}],
			teleop_fuel_scored: [{shotPct: 50, missCount: 1}, {shotPct: 25, missCount: 9}],
			endgame_fuel_scored: [{shotPct: 100, missCount: 0}],
		};
		const match = new Game(games[2026]!, data);
		expect(match.autonomousScore).toBe(23);
		expect(match.teleopScore).toBe(4);
		expect(match.endgameScore).toBe(30);
		expect(match.traversalScore).toBe(35);
		expect(match.totalScore).toBe(57);
	});

	test('2026 shift visibility reflects the auto winner', () => {
		const data = initGameData(2026);
		const game = games[2026]!;
		expect(game.pages[2]!.sections(data)).toContain('teleop_fuel_scoring');
		expect(game.pages[3]!.sections(data)).not.toContain('teleop_fuel_scoring');
		expect(game.pages[2]!.sections({...data, won_auto: true})).not.toContain('teleop_fuel_scoring');
		expect(game.pages[3]!.sections({...data, won_auto: true})).toContain('teleop_fuel_scoring');
	});

	test('2026 reports without pit data retain shooting, passing and climb observations', () => {
		const data = {...initGameData(2026), autonomous_climb: true, traversal_level: 'Level 2',
			autonomous_fuel_scored: [{shotPct: 100, missCount: 2}],
			teleop_fuel_scored: [{shotPct: 50, missCount: 1}],
			endgame_fuel_scored: [{shotPct: 25, missCount: 0}],
			teleop_fuel_passed: 12, teleop_fuel_passed_inactive: 7,
		};
		const team = new Team(games[2026]!);
		const match = new Game(games[2026]!, data);
		team.games = [match];
		expect(getFuelShootingStats(match.data)).toEqual({batches: 3, hopperLoads: 1.75, misses: 3});
		expect(match.traversalScore).toBe(35);
		expect(team.getAverageValue('teleop_fuel_passed')).toBe(12);
		expect(team.getAverageValue('teleop_fuel_passed_inactive')).toBe(7);
		expect(match.isScoreComplete).toBe(false);
		expect(team.isScoreComplete).toBe(false);
		expect(match.game.scoreSummary[0]!.label(match)).toBe('Total (partial)');
		const recordedShooting = team.game.mainPageSections.find(section => section.title === 'Recorded Shooting')!;
		expect(recordedShooting.cards.map(card => card.val(team))).toEqual(['3.0', '1.8', '3.0']);
		expect(match.game.gameDetailedBreakdowns[0]!.stats.map(stat => stat.val(match))).toEqual(['3', '1.75', '3']);

		// The only additional data needed to recover fuel scores is capacity.
		const complete = new Game(games[2026]!, {...data, max_ball_capacity: 20});
		team.games = [complete];
		expect(complete.isScoreComplete).toBe(true);
		expect(team.isScoreComplete).toBe(true);
		expect(complete.totalScore).toBe(67);
		expect(getFuelShootingStats(complete.data)).toEqual(getFuelShootingStats(data));
		expect(complete.game.scoreSummary[0]!.label(complete)).toBe('Total');
	});

	test('missing or invalid 2026 capacity never fabricates fuel scores', () => {
		for (const capacity of [undefined, null, '', 'invalid', 0, -10, Infinity, 'Infinity', true, []]) {
			expect(getHopperCapacity(capacity)).toBeUndefined();
			const match = new Game(games[2026]!, {max_ball_capacity: capacity, teleop_fuel_scored: [{shotPct: 100, missCount: 0}]});
			expect(match.isScoreComplete).toBe(false);
			expect(match.totalScore).toBe(0);
		}
		expect(getHopperCapacity('20')).toBe(20);
		for (const game of Object.values(games)) expect(new Game(game, {}).isScoreComplete).toBe(true);
		const mixedTeam = new Team(games[2026]!);
		mixedTeam.games = [new Game(games[2026]!, {}), new Game(games[2026]!, {teleop_fuel_scored: [{shotPct: 50, missCount: 0}]})];
		expect(mixedTeam.isScoreComplete).toBe(false);
	});

	test('empty teams and sparse historical reports do not produce NaN', () => {
		for (const game of Object.values(games)) {
			const team = new Team(game);
			expect(team.averageTotalScore).toBe(0);
			for (const section of game.mainPageSections) {
				for (const card of section.cards) expect(Number.isFinite(card.numericVal(team))).toBe(true);
			}
			team.games = [new Game(game, {})];
			expect(Number.isFinite(team.averageTotalScore)).toBe(true);
		}
	});
});
