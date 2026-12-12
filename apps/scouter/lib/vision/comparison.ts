// Human fuel excludes climb; vision teleop includes the human endgame phase.
// Both are estimates and must remain separate in aggregates.
export function humanFuel(game: {
	isScoreComplete: boolean;
	autonomous_fuel_scored?: number;
	teleop_fuel_scored?: number;
	endgame_fuel_scored?: number;
} | undefined, year: number): number | null {
	if (!game || year !== 2026 || !game.isScoreComplete) return null;
	const values = [game.autonomous_fuel_scored, game.teleop_fuel_scored, game.endgame_fuel_scored];
	return values.every(value => typeof value === 'number' && Number.isFinite(value))
		? (values as number[]).reduce((sum, value) => sum + value, 0) : null;
}
