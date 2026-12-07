import {doc, runTransaction, serverTimestamp, type Firestore} from "firebase/firestore";
import {assignmentIdFor, canDrawMatch, type DrawMatch, type ScoutingSlot} from "../assignment-draw";
import {EventMatch} from "../models/EventMatch";

// Progress advances only after a complete transaction commits. Callers can report partial saves.
export async function saveAssignmentDraw(
	db: Firestore, eventId: string, assignments: ScoutingSlot[], matches: DrawMatch[], team: number, creator: string,
	knownAssignments: (ScoutingSlot & {id: string})[], onProgress: (savedCount: number) => void = () => {},
): Promise<number> {
	const robotKeys = new Set<string>();
	const personKeys = new Set<string>();
	for (const slot of assignments) {
		const match = matches.find(item => item.matchNumber === slot.matchNumber);
		const robotKey = `${slot.matchNumber}:${slot.teamNumber}`;
		const personKey = `${slot.matchNumber}:${slot.scouterId}`;
		if (!match || !canDrawMatch(match) || !slot.scouterId
			|| ![...match.redTeams, ...match.blueTeams].includes(slot.teamNumber)
			|| robotKeys.has(robotKey) || personKeys.has(personKey)) {
			throw new Error('Invalid draw. Generate a new preview.');
		}
		robotKeys.add(robotKey);
		personKeys.add(personKey);
	}
	let savedCount = 0;
	const matchNumbers = [...new Set(assignments.map(slot => slot.matchNumber))];
	// Keep each transaction below Firestore's write limit, including full six-robot matches.
	for (let offset = 0; offset < matchNumbers.length; offset += 60) {
		const numbers = new Set(matchNumbers.slice(offset, offset + 60));
		const chunk = assignments.filter(slot => numbers.has(slot.matchNumber));
		const chunkMatches = matches.filter(match => numbers.has(match.matchNumber));
		await runTransaction(db, async transaction => {
			const matchDocs = await Promise.all(chunkMatches.map(match => transaction.get(doc(db, 'events', eventId, 'matches', match.id))));
			for (let i = 0; i < matchDocs.length; i++) {
				const current = EventMatch.fromMap(matchDocs[i].id, eventId, matchDocs[i].data() ?? {});
				const expected = chunkMatches[i];
				if (!matchDocs[i].exists() || !canDrawMatch(current) || current.matchNumber !== expected.matchNumber
					|| JSON.stringify([current.redTeams, current.blueTeams]) !== JSON.stringify([expected.redTeams, expected.blueTeams])) {
					throw new Error('The match schedule changed. Generate a new preview.');
				}
			}
			const scouterIds = [...new Set(chunk.map(slot => slot.scouterId))];
			const activeDocs = await Promise.all(scouterIds.map(id => transaction.get(doc(db, 'events', eventId, 'activeUsers', id))));
			if (activeDocs.some(snapshot => snapshot.data()?.active !== true)) {
				throw new Error('A selected scouter is no longer active. Generate a new preview.');
			}
			// Concurrent draws read the same robot slots, so conflicting commits retry.
			const ids = new Map<string, string>();
			for (const match of chunkMatches) {
				for (const teamNumber of [...match.redTeams, ...match.blueTeams]) {
					ids.set(assignmentIdFor(match.matchNumber, teamNumber), match.matchNumber);
				}
			}
			for (const slot of knownAssignments.filter(slot => numbers.has(slot.matchNumber))) ids.set(slot.id, slot.matchNumber);
			const snapshots = await Promise.all([...ids.keys()].map(id => transaction.get(doc(db, 'events', eventId, 'assignments', id))));
			const existing = snapshots.filter(snapshot => snapshot.exists()).map(snapshot => snapshot.data()!);
			for (const slot of chunk) {
				if (existing.some(data => String(data.match_number) === slot.matchNumber
					&& (String(data.team_number) === slot.teamNumber || data.scouter_id === slot.scouterId))) {
					throw new Error('Assignments changed while saving. Generate a new preview.');
				}
				transaction.set(doc(db, 'events', eventId, 'assignments', assignmentIdFor(slot.matchNumber, slot.teamNumber)), {
					owning_team: team, team_number: slot.teamNumber, match_number: slot.matchNumber,
					scouter_id: slot.scouterId, scouter_name: slot.scouterName, created_by: creator,
					created_at: serverTimestamp(), updated_at: serverTimestamp(), notified_at: null,
					last_nexus_status: null, nexus_data_as_of_time: null, notification_result: null, notification_error: null,
				});
			}
		});
		savedCount += chunk.length;
		onProgress(savedCount);
	}
	return savedCount;
}
