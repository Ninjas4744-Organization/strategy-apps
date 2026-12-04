export type ShooterBatch = {
	shotPct: number;
	missCount: number;
	pageNum: number;
	batchNumber: number;
};

export const batchesOnPage = (value: unknown, pageNum: number): ShooterBatch[] =>
	Array.isArray(value) ? value.filter(batch => batch?.pageNum === pageNum) : [];

export const appendBatch = (value: unknown, pageNum: number) => {
	const all: ShooterBatch[] = Array.isArray(value) ? value : [];
	const onPage = batchesOnPage(all, pageNum);
	const batchNumber = Math.max(-1, ...onPage.map(batch => batch.batchNumber)) + 1;
	return {batchNumber, batches: [...all, {shotPct: 0, missCount: 0, batchNumber, pageNum}]};
};

export const removeBatch = (value: ShooterBatch[], pageNum: number, batchNumber: number) =>
	value.filter(batch => batch.pageNum !== pageNum || batch.batchNumber !== batchNumber);

export const updateBatch = (value: ShooterBatch[], pageNum: number, batchNumber: number, changes: Partial<Pick<ShooterBatch, 'shotPct' | 'missCount'>>) =>
	value.map(batch => batch.pageNum === pageNum && batch.batchNumber === batchNumber ? {...batch, ...changes} : batch);
