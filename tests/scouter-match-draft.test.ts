import {describe, expect, test} from "bun:test";
import {MatchDraftStorage, PitDraftStorage, type MatchDraft, type PitDraft} from "../apps/scouter/lib/matchDraft";

const memory = () => {
	const entries = new Map<string, string>();
	return {
		getItem: async (key: string) => entries.get(key) ?? null,
		setItem: async (key: string, value: string) => { entries.set(key, value); },
		removeItem: async (key: string) => { entries.delete(key); },
	};
};

const sample: MatchDraft = {
	id: "draft-1", ownerId: "scout-1", eventId: "event-1", year: 2026,
	teamNumber: "4744", gameNumber: "11", matchType: "qualification", data: {autonomous_climb: false},
};

describe("persistent match draft", () => {
	test("resumes data after a new app instance opens the same draft", async () => {
		const disk = memory();
		const first = new MatchDraftStorage(disk, "test");
		await first.begin(sample);
		await first.save({...sample, data: {autonomous_climb: true, teleop_fuel_scored: [{pageNum: 1, shotPct: 75, missCount: 2}]}});
		const reopened = await new MatchDraftStorage(disk, "test").begin({...sample, id: "different-id"});
		expect(reopened.id).toBe(sample.id);
		expect(reopened.data.autonomous_climb).toBe(true);
		expect(reopened.data.teleop_fuel_scored).toEqual([{pageNum: 1, shotPct: 75, missCount: 2}]);
	});

	test("new match cannot overwrite a different unfinished report", async () => {
		const draft = new MatchDraftStorage(memory(), "test");
		await draft.begin(sample);
		await expect(draft.begin({...sample, id: "draft-2", gameNumber: "12"})).rejects.toThrow("unfinished match");
		expect((await draft.load(sample.ownerId, sample.eventId))?.id).toBe(sample.id);
	});

	test("drafts are isolated by account, event and environment", async () => {
		const disk = memory();
		const live = new MatchDraftStorage(disk, "live");
		await live.begin(sample);
		expect(await live.load("another-user", sample.eventId)).toBeNull();
		expect(await live.load(sample.ownerId, "another-event")).toBeNull();
		expect(await new MatchDraftStorage(disk, "emulator").load(sample.ownerId, sample.eventId)).toBeNull();
	});

	test("serialized writes retain the latest edit and don't resurrect a discarded draft", async () => {
		const draft = new MatchDraftStorage(memory(), "test");
		await draft.begin(sample);
		await Promise.all([draft.save({...sample, data: {score: 1}}), draft.save({...sample, data: {score: 2}})]);
		expect((await draft.load(sample.ownerId, sample.eventId))?.data.score).toBe(2);
		await draft.remove(sample);
		await draft.save({...sample, data: {score: 3}});
		expect(await draft.load(sample.ownerId, sample.eventId)).toBeNull();
	});

	test("a stale cleanup cannot delete a new draft", async () => {
		const draft = new MatchDraftStorage(memory(), "test");
		await draft.begin(sample);
		await draft.remove(sample);
		const next = {...sample, id: "draft-2", gameNumber: "12"};
		await draft.begin(next);
		await draft.remove(sample);
		expect((await draft.load(sample.ownerId, sample.eventId))?.id).toBe(next.id);
	});
});


describe("persistent pit draft", () => {
	test("pit and match drafts are independent and pit observations survive reload", async () => {
		const disk = memory();
		const match = new MatchDraftStorage(disk, "test");
		await match.begin(sample);
		const pit: PitDraft = {
			id: "pit-1", ownerId: sample.ownerId, eventId: sample.eventId,
			teamNumber: "1690", year: 2026, data: {max_ball_capacity: "43"},
		};
		const pitStore = new PitDraftStorage(disk, "test");
		await pitStore.begin(pit);
		await pitStore.save({...pit, data: {max_ball_capacity: "44", goes_under_the_trench: true}});
		const restored = await new PitDraftStorage(disk, "test").load(pit.ownerId, pit.eventId);
		expect(restored?.data).toEqual({max_ball_capacity: "44", goes_under_the_trench: true});
		expect((await match.load(sample.ownerId, sample.eventId))?.id).toBe(sample.id);
		await expect(pitStore.begin({...pit, teamNumber: "3339"})).rejects.toThrow("unfinished pit");
		await pitStore.remove(pit);
		expect(await pitStore.load(pit.ownerId, pit.eventId)).toBeNull();
		expect(await match.load(sample.ownerId, sample.eventId)).not.toBeNull();
	});
});
