export const fuelScoredFields = ['autonomous_fuel_scored', 'teleop_fuel_scored', 'endgame_fuel_scored'];

export const getHopperCapacity = (value: unknown): number | undefined => {
	if (typeof value !== 'number' && typeof value !== 'string') return undefined;
	const capacity = Number(value);
	return Number.isFinite(capacity) && capacity > 0 ? capacity : undefined;
};

export const getFuelShootingStats = (data: Record<string, unknown>, fields = fuelScoredFields) => {
	let batches = 0;
	let hopperLoads = 0;
	let misses = 0;
	for (const field of fields) {
		for (const batch of Array.isArray(data[field]) ? data[field] : []) {
			const pct = Number(batch?.shotPct);
			const missCount = Number(batch?.missCount);
			if (!Number.isFinite(pct) || !Number.isFinite(missCount)) continue;
			batches++;
			hopperLoads += Math.max(0, Math.min(100, pct)) / 100;
			misses += Math.max(0, missCount);
		}
	}
	return {batches, hopperLoads, misses};
};

export const isFuelScoreComplete = (data: Record<string, unknown>) =>
	getHopperCapacity(data.max_ball_capacity) !== undefined || getFuelShootingStats(data).hopperLoads === 0;
