import type {FRCGame} from "../types.ts";
import {MD2Colors} from "../colors";
import {getFuelShootingStats, getHopperCapacity, isFuelScoreComplete} from "./rebuiltScoring";
import type {Team} from "../calculations";

enum TraversalLevel {
	NONE = 'None',
	L1 = 'Level 1',
	L2 = 'Level 2',
	L3 = 'Level 3',
}

const calculateBatchScore = (game: Record<string, any>, field: string) => {
	let score = 0;
	const maxBallCapacity = getHopperCapacity(game.max_ball_capacity) ?? 0;
	for (const batch of Array.isArray(game[field]) ? game[field] : []) {
		const pct = Number(batch?.shotPct);
		const misses = Number(batch?.missCount);
		if (!Number.isFinite(pct) || !Number.isFinite(misses)) continue;
		score += Math.max(0, Math.max(0, maxBallCapacity) * Math.max(0, Math.min(100, pct)) / 100 - Math.max(0, misses));
	}
	return score;
};

const averageShootingStat = (team: Team, stat: keyof ReturnType<typeof getFuelShootingStats>) =>
	team.games.length ? team.games.reduce((sum, game) => sum + getFuelShootingStats(game.data)[stat], 0) / team.games.length : 0;

export const REBUILT: FRCGame = {
	sections: {
		auto_fuel: {
			color: MD2Colors.orange500,
			title: "Autonomous Fuel",
			icon: 'auto-awesome',
			id: 'auto_fuel',
			fields: {
				autonomous_fuel_scored: {
					type: 'batch-shooter',
					title: 'Fuel Scored',
					color: MD2Colors.blue500,
					getScore: (game) => calculateBatchScore(game, 'autonomous_fuel_scored'),
				},
				autonomous_fuel_passed: {
					type: 'adder',
					title: 'Fuel Passed',
					color: MD2Colors.green500,
					adderValues: [1, 3, 5, 10, 15, 20],
					getScore: () => 0,
				}
			}
		},
		auto_traversal: {
			color: MD2Colors.purple500,
			title: "Autonomous Traversal",
			icon: 'directions-run',
			id: 'auto_traversal',
			fields: {
				autonomous_climb: {
					type: 'bool',
					title: 'Autonomous Climb',
					color: MD2Colors.purple500,
					getScore: (game) => game['autonomous_climb'] ? 15 : 0,
				},
				won_auto: {
					type: 'bool',
					title: 'Won Autonomous',
					color: MD2Colors.amber500,
					getScore: () => 0,
				}
			}
		},
		teleop_fuel_scoring: {
			color: MD2Colors.white,
			title: "Fuel Scoring",
			icon: 'sports-handball',
			id: 'teleop_fuel_scoring',
			fields: {
				teleop_fuel_scored: {
					type: 'batch-shooter',
					title: 'Fuel Scored',
					color: MD2Colors.blue500,
					getScore: (game) => calculateBatchScore(game, 'teleop_fuel_scored'),
				}
			},
		},
		teleop_fuel_passing: {
			color: MD2Colors.green500,
			title: "Fuel Passing",
			icon: 'swap-horiz',
			id: 'teleop_fuel_passing',
			fields: {
				teleop_fuel_passed: {
					type: 'adder',
					title: 'Fuel Passed',
					color: MD2Colors.green500,
					adderValues: [1, 3, 5, 10, 15, 20],
					getScore: () => 0,
				},
			},
		},
		teleop_fuel_passing_inactive: {
			color: MD2Colors.green500,
			title: "Fuel Passing",
			icon: 'swap-horiz',
			id: 'teleop_fuel_passing_inactive',
			fields: {
				teleop_fuel_passed_inactive: {
					type: 'adder',
					title: 'Fuel Passed',
					color: MD2Colors.green500,
					adderValues: [1, 3, 5, 10, 15, 20],
					getScore: () => 0,
				},
			},
		},
		endgame_fuel_scoring: {
			color: MD2Colors.white,
			title: "Fuel Scoring",
			icon: 'sports-handball',
			id: 'endgame_fuel_scoring',
			fields: {
				endgame_fuel_scored: {
					type: 'batch-shooter',
					title: 'Fuel Scored',
					color: MD2Colors.blue500,
					getScore: (game) => calculateBatchScore(game, 'endgame_fuel_scored'),
				}
			},
		},
		endgame_fuel_passing: {
			color: MD2Colors.green500,
			title: "Fuel Passing",
			icon: 'swap-horiz',
			id: 'endgame_fuel_passing',
			fields: {
				endgame_fuel_passed: {
					type: 'adder',
					title: 'Fuel Passed',
					color: MD2Colors.green500,
					adderValues: [1, 3, 5, 10, 15, 20],
					getScore: () => 0,
				},
			},
		},
		traversal: {
			color: MD2Colors.blue500,
			title: "Traversal Level",
			icon: "directions-run",
			id: 'traversal',
			fields: {
				traversal_level: {
					title: 'Traversal Level',
					type: 'enum',
					color: MD2Colors.blue500,
					values: TraversalLevel,
					defaultValue: TraversalLevel.NONE,
					getScore: (game) => {
						switch ((game.traversal_level ?? game.cage_level) as TraversalLevel) {
							case TraversalLevel.L1:
								return 10;
							case TraversalLevel.L2:
								return 20;
							case TraversalLevel.L3:
								return 30;
							default:
								return 0;
						}
					}
				}
			},
		}
	},
	pages: [
		{
			title: "Autonomous",
			description: 'Full auto control',
			icon: 'sports-esports',
			phase: 'autonomous',
			sections: () => ['auto_fuel', 'auto_traversal']
		},
		{
			title: 'Transition shift',
			description: 'Both hubs are active',
			icon: 'sync-alt',
			phase: 'teleop',
			sections: () => ['teleop_fuel_scoring', 'teleop_fuel_passing'],
		},
		{
			title: 'Shift 1',
			description: 'Your hub is active if you lost autonomous',
			icon: '1k',
			phase: 'teleop',
			sections: (game) => game.won_auto ? ['teleop_fuel_passing_inactive'] : ['teleop_fuel_scoring', 'teleop_fuel_passing'],
		},
		{
			title: 'Shift 2',
			description: 'Your hub is active if you won autonomous',
			icon: '2k',
			phase: 'teleop',
			sections: (game) => game.won_auto ? ['teleop_fuel_scoring', 'teleop_fuel_passing'] : ['teleop_fuel_passing_inactive'],
		},
		{
			title: 'Shift 3',
			description: 'Your hub is active if you lost autonomous',
			icon: '3k',
			phase: 'teleop',
			sections: (game) => game.won_auto ? ['teleop_fuel_passing_inactive'] : ['teleop_fuel_scoring', 'teleop_fuel_passing'],
		},
		{
			title: 'Shift 4',
			description: 'Your hub is active if you won autonomous',
			icon: '4k',
			phase: 'teleop',
			sections: (game) => game.won_auto ? ['teleop_fuel_scoring', 'teleop_fuel_passing'] : ['teleop_fuel_passing_inactive'],
		},
		{
			title: 'Endgame',
			description: 'Climb to the top',
			icon: 'sports-motorsports',
			phase: 'endgame',
			sections: () => ['endgame_fuel_scoring', 'endgame_fuel_passing', 'traversal'],
		}
	],
	pitScoutingAttributes: {
		maxBallCapacity: {
			id: 'max_ball_capacity',
			title: 'What is the maximum number of balls your robot can hold?',
			description: 'If the robot can hold 5 balls, type 5',
			type: 'number',
		},
		hopperFillingEfficiency: {
			id: 'hopper_filling_efficiency',
			title: 'How fast can your robot fill the hopper?',
			description: 'balls/seconds',
			type: 'number',
		},
		goesUnderTheTrench: {
			id: 'goes_under_the_trench',
			title: 'Can your robot go under the trench?',
			type: 'bool',
		},
		goesOverTheBump: {
			id: 'goes_over_the_bump',
			title: 'Can your robot go over the bump?',
			type: 'bool',
		},
		hasAuto: {
			id: 'has_auto',
			title: 'Does your robot have autonomous?',
			type: 'bool',
		},
		whereDoesItCollectBallsInAuto: {
			id: 'where_does_it_collect_balls_in_auto',
			title: 'Where does it collect balls in auto?',
			description: 'Outpost? Depot? Middle of the field?',
			type: 'text',
		},
		howManyAutoTypes: {
			id: 'how_many_auto_types',
			title: 'How many different types of auto does your robot have?',
			type: 'number',
		},
		autoTypesDescription: {
			id: 'auto_types_description',
			title: 'Describe the different types of auto your robot has',
			type: 'text',
		},
		defenseNotes: {
			id: 'defense_notes',
			title: "Describe this team's defense",
			description: 'Driving style, blocking ability, fouls, and how they react under pressure',
			type: 'text',
		},
		canClimbInAuto: {
			id: 'can_climb_in_auto',
			title: 'Can your robot climb in auto?',
			type: 'bool',
		},
		canClimbToLevel3: {
			id: 'can_climb_to_level_3',
			title: 'Can your robot climb to level 3?',
			type: 'bool',
		},
		climbToLevel3Time: {
			id: 'climb_to_level_3_time',
			title: 'If yes, how long does it take to climb to level 3?',
			description: 'Seconds for the level 3 climb',
			type: 'number',
		},
		canClimbAtAll: {
			id: 'can_climb_at_all',
			title: 'Can your robot climb at all?',
			type: 'bool',
		},
		climbToLevel1Time: {
			id: 'climb_time',
			title: 'If yes, how long does it take to climb to level 1?',
			description: 'Seconds for the level 1 climb',
			type: 'number',
		},
		whereDoYouClimb: {
			id: 'where_do_you_climb',
			title: 'Where do you climb?',
			type: 'enum',
			values: {
				right: 'right',
				center: 'center',
				left: 'left',
			},
			defaultValue: 'center',
		},
	},
	fieldCalculations: {
		fuelScore: ['autonomous_fuel_scored', 'teleop_fuel_scored', 'endgame_fuel_scored'],
		traversalScore: ['autonomous_climb', 'traversal_level'],
	},
	amountCalculations: {
		fuelPassed: ['autonomous_fuel_passed', 'teleop_fuel_passed', 'endgame_fuel_passed'],
		fuelScored: ['autonomous_fuel_scored', 'teleop_fuel_scored', 'endgame_fuel_scored'],
		autonomousWon: ['won_auto'],
	},
	totalCalculations: {
		autonomousScore: ['autonomous_fuel_scored', 'autonomous_climb'],
		teleopScore: ['teleop_fuel_scored'],
		endgameScore: ['endgame_fuel_scored', 'traversal_level'],
	},
	totalScore: ['autonomousScore', 'teleopScore', 'endgameScore'],
	isScoreComplete: isFuelScoreComplete,
	mainPageSections: [
		{
			title: 'Recorded Shooting',
			description: 'Match observations available without pit scouting',
			cards: [
				{
					label: 'Avg Shooting Batches', icon: 'sports-handball', color: MD2Colors.blue500,
					val: team => averageShootingStat(team, 'batches').toFixed(1),
					numericVal: team => averageShootingStat(team, 'batches'),
				},
				{
					label: 'Avg Hopper Loads Shot', icon: 'inventory', color: MD2Colors.orange500,
					val: team => averageShootingStat(team, 'hopperLoads').toFixed(1),
					numericVal: team => averageShootingStat(team, 'hopperLoads'),
				},
				{
					label: 'Avg Misses', icon: 'close', color: MD2Colors.red500,
					val: team => averageShootingStat(team, 'misses').toFixed(1),
					numericVal: team => averageShootingStat(team, 'misses'),
				},
			],
		},
		{
			title: 'Autonomous',
			description: '',
			cards: [
				{
					label: 'Avg Auto Score',
					icon: 'sports-esports',
					color: MD2Colors.orange500,
					val: (team) => team.getAverageScore('autonomousScore').toFixed(1),
					numericVal: (team) => team.getAverageScore('autonomousScore'),
				},
				{
					label: 'Climbs In Auto',
					icon: 'directions-run',
					color: MD2Colors.purple500,
					val: (team) => team.games.reduce((sum, game) => sum + (game['autonomous_climb'] ? 1 : 0), 0) + '/' + team.games.length,
					numericVal: (team) => team.games.reduce((sum, game) => sum + (game['autonomous_climb'] ? 1 : 0), 0),
				},
				{
					label: 'Fuel Scored (Auto)',
					icon: 'sports-handball',
					color: MD2Colors.blue500,
					val: (team) => team.isScoreComplete ? team.getAverageScore('autonomous_fuel_scored').toFixed(1) : '—',
					numericVal: (team) => team.getAverageScore('autonomous_fuel_scored'),
				}
			],
		},
		{
			title: 'Teleop - Fuel',
			description: '',
			cards: [
				{
					label: 'Avg Teleop Score',
					icon: 'sports-esports',
					color: MD2Colors.green500,
					val: (team) => team.getAverageScore('teleopScore').toFixed(1),
					numericVal: team => team.getAverageScore('teleopScore'),
				}
			],
		},
		{
			title: 'Teleop - Passing',
			description: '',
			cards: [
				{
					label: 'Fuel Passed - Inactive',
					icon: 'swap-horiz',
					color: MD2Colors.green500,
					val: (team) => team.getAverageValue('teleop_fuel_passed_inactive').toFixed(1),
					numericVal: team => team.getAverageValue('teleop_fuel_passed_inactive'),
				},
				{
					label: 'Fuel Passed - Active',
					icon: 'swap-horiz',
					color: MD2Colors.green500,
					val: (team) => team.getAverageValue('teleop_fuel_passed').toFixed(1),
					numericVal: team => team.getAverageValue('teleop_fuel_passed'),
				},
			],
		},
		{
			title: 'Endgame',
			description: '',
			cards: [
				{
					label: 'Avg Endgame Score',
					icon: 'sports-motorsports',
					color: MD2Colors.blue500,
					val: (team) => team.getAverageScore('endgameScore').toFixed(1),
					numericVal: team => team.getAverageScore('endgameScore'),
				},
				{
					label: 'Average Traversal Level',
					icon: 'directions-run',
					color: MD2Colors.blue500,
					val: (team) => {
						const totalLevels = team.games.reduce((sum, game) => {
							switch (game.getValue('traversal_level')) {
								case TraversalLevel.L1:
									return sum + 1;
								case TraversalLevel.L2:
									return sum + 2;
								case TraversalLevel.L3:
									return sum + 3;
								default:
									return sum;
							}
						}, 0);
						return (team.games.length ? totalLevels / team.games.length : 0).toFixed(1);
					},
					numericVal: team => {
						const totalLevels = team.games.reduce((sum, game) => {
							switch (game.getValue('traversal_level')) {
								case TraversalLevel.L1:
									return sum + 1;
								case TraversalLevel.L2:
									return sum + 2;
								case TraversalLevel.L3:
									return sum + 3;
								default:
									return sum;
							}
						}, 0);
						return team.games.length ? totalLevels / team.games.length : 0;
					}
				}
			],
		},
	],
	insights: [],
	recommendations: [],
	strengths: [],
	weaknesses: [],
	breakdownGraph: [],
	gameCard: [],
	performance: [
		{
			label: 'Autonomous Performance',
			val: team => team.getAverageScore('autonomousScore'),
			color: MD2Colors.orange500,
		},
		{
			label: 'Teleop Performance',
			val: team => team.getAverageScore('teleopScore'),
			color: MD2Colors.green500,
		},
		{
			label: 'Endgame Performance',
			val: team => team.getAverageScore('endgameScore'),
			color: MD2Colors.blue500,
		},
	],
	scoreSummary: [
		{label: game => game.isScoreComplete ? 'Total' : 'Total (partial)', val: game => game.totalScore.toFixed(1), color: MD2Colors.amber500},
		{label: game => game.isScoreComplete ? 'Autonomous' : 'Autonomous (partial)', val: game => game.autonomousScore.toFixed(1), color: MD2Colors.orange500},
		{label: game => game.isScoreComplete ? 'Teleop' : 'Teleop (partial)', val: game => game.teleopScore.toFixed(1), color: MD2Colors.green500},
		{label: game => game.isScoreComplete ? 'Endgame' : 'Endgame (partial)', val: game => game.endgameScore.toFixed(1), color: MD2Colors.blue500},
	],
	gameDetailedBreakdowns: [
		{
			title: 'Recorded Shooting',
			stats: [
				{label: 'Shooting Batches', val: game => String(getFuelShootingStats(game.data).batches), color: MD2Colors.blue500},
				{label: 'Hopper Loads Shot', val: game => getFuelShootingStats(game.data).hopperLoads.toFixed(2), color: MD2Colors.orange500},
				{label: 'Misses', val: game => String(getFuelShootingStats(game.data).misses), color: MD2Colors.red500},
			],
			extraStats: [],
		},
	],
	teamDetailedBreakdowns: [],
};
