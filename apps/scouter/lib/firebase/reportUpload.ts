import {doc, runTransaction, serverTimestamp, Timestamp, type Firestore} from "firebase/firestore";
import type {QueuedReport} from "../reportQueue";
import {UserType} from "../interfaces/UserType";

export async function uploadReport(db: Firestore, report: QueuedReport, currentUserId: () => string | undefined) {
	if (!report.scouter_id || currentUserId() !== report.scouter_id) throw new Error('Sign in as the original scouter.');
	const {type, eventId, queue_id, queue_error: _queueError, queued_at, ...data} = report;
	if (!eventId || !Number.isInteger(Number(report.team_number)) || Number(report.team_number) <= 0 ||
		(type === 'game' && (!Number.isInteger(Number(report.game_number)) || Number(report.game_number) <= 0))) {
		throw new Error('Invalid saved report. Copy it for recovery.');
	}
	if (type !== 'game' && type !== 'pit') throw new Error('Unknown report type. Saved locally for recovery.');
	const teamId = String(Number(report.team_number));
	const eventRef = doc(db, 'events', eventId);
	const teamRef = doc(eventRef, 'teams', teamId);
	const reportRef = type === 'pit'
		? doc(eventRef, 'pit', teamId)
		: doc(teamRef, report.match_type === 'practice' ? 'practiceGames' : 'games', String(Number(report.game_number)));

	await runTransaction(db, async transaction => {
		if (currentUserId() !== report.scouter_id) throw new Error('Sign in as the original scouter.');
		const existing = await transaction.get(reportRef);
		// A previous upload may have succeeded before the device could update its queue.
		if (existing.data()?.submission_id === queue_id) return;
		if (type === 'game' && existing.exists()) {
			throw new Error('Another report already exists for this team and match. Ask an admin to review.');
		}

		// An old offline pit report must not replace a newer edit.
		const existingTimestamp = existing.data()?.timestamp;
		if (type === 'pit' && queued_at && existingTimestamp instanceof Timestamp && existingTimestamp.toMillis() > queued_at) {
			throw new Error('A newer pit report already exists. Ask an admin to review.');
		}

		const event = await transaction.get(eventRef);
		if (!event.exists() || event.data().active === false) throw new Error('Event is closed or unavailable.');
		const profile = await transaction.get(doc(db, 'users', report.scouter_id!));
		const role = profile.data()?.type;
		const isAdmin = role === UserType.APP_ADMIN;
		const active = await transaction.get(doc(eventRef, 'activeUsers', report.scouter_id!));
		const canWriteGame = isAdmin || active.data()?.active === true;
		if (!canWriteGame && !(type === 'pit' && role === UserType.TEAM_ADMIN)) {
			throw new Error('Not active for this event. Ask your team admin to activate you.');
		}

		if (canWriteGame) transaction.set(teamRef, {team_number: report.team_number}, {merge: true});
		transaction.set(reportRef, {...data, submission_id: queue_id, timestamp: serverTimestamp()});
	});
}

