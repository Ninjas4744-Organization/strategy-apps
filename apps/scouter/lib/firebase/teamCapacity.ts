import {doc, serverTimestamp, setDoc, type Firestore} from "firebase/firestore";
import {getHopperCapacity} from "@ninjas-strategy/frc-games";

export async function saveTeamHopperCapacity(db: Firestore, eventId: string, teamId: string, value: string | number, scouterId: string) {
	const capacity = getHopperCapacity(value);
	if (capacity === undefined || !Number.isSafeInteger(capacity)) throw new Error('Enter a positive whole number for hopper capacity.');
	if (!eventId || !/^\d+$/.test(teamId) || Number(teamId) <= 0 || !scouterId) throw new Error('Team, event or account unavailable.');
	await setDoc(doc(db, 'events', eventId, 'pit', teamId), {
		max_ball_capacity: capacity,
		scouter_id: scouterId,
		timestamp: serverTimestamp(),
	}, {merge: true});
}
