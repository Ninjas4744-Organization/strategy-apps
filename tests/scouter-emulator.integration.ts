// Run only against an isolated local Firebase emulator, never a live project.
import assert from "node:assert/strict";
import {initializeApp, deleteApp} from "firebase/app";
import {getAuth, connectAuthEmulator, createUserWithEmailAndPassword} from "firebase/auth";
import {getFirestore, connectFirestoreEmulator, doc, getDocFromServer, setDoc, updateDoc, terminate, Timestamp} from "firebase/firestore";
import {initializeApp as initializeAdmin, deleteApp as deleteAdmin} from "firebase-admin/app";
import {getFirestore as getAdminFirestore} from "firebase-admin/firestore";
import {uploadReport} from "../apps/scouter/lib/firebase/reportUpload";
import {saveTeamHopperCapacity} from "../apps/scouter/lib/firebase/teamCapacity";
import {Game, games} from "../packages/frc-games";
import type {QueuedReport} from "../apps/scouter/lib/reportQueue";

const projectId = process.env.GCLOUD_PROJECT ?? "demo-scouter-audit";
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!projectId.startsWith("demo-") || !firestoreHost?.startsWith("127.0.0.1:") || !authHost?.startsWith("127.0.0.1:")) {
	throw new Error("This test requires a demo project and explicit localhost emulator addresses.");
}
const [host, port] = firestoreHost.split(":");
const adminApp = initializeAdmin({projectId});
const adminDb = getAdminFirestore(adminApp);
const suffix = Date.now().toString();
const eventId = `competition-test-${suffix}`;
const event = adminDb.doc(`events/${eventId}`);
const clients: {app: ReturnType<typeof initializeApp>; db: ReturnType<typeof getFirestore>}[] = [];

async function scout(name: string, type = "scouter", active = true) {
	const app = initializeApp({apiKey: "demo-key", projectId, appId: "1:000000000000:web:demo"}, `${name}-${suffix}`);
	const auth = getAuth(app);
	connectAuthEmulator(auth, `http://${authHost}`, {disableWarnings: true});
	const db = getFirestore(app);
	connectFirestoreEmulator(db, host!, Number(port));
	clients.push({app, db});
	const {user} = await createUserWithEmailAndPassword(auth, `${name}-${suffix}@test.invalid`, "test-password");
	// Normal enrollment writes the signed-in user's own profile. Administrative
	// bootstrap remains a trusted emulator-only operation.
	if (type === "scouter" || type === "team_admin") {
		await setDoc(doc(db, "users", user.uid), {name, team: 4744, type});
	} else {
		await adminDb.doc(`users/${user.uid}`).set({name, team: 4744, type});
	}
	await event.collection("activeUsers").doc(user.uid).set({active});
	return {db, uid: user.uid, upload: (report: QueuedReport) => uploadReport(db, report, () => auth.currentUser?.uid)};
}

try {
	await event.set({active: true, year: 2026, teams: ["frc4744", "frc1690"]});
	const a = await scout("ScoutA");
	const b = await scout("ScoutB");
	const inactive = await scout("Inactive", "scouter", false);
	const admin = await scout("Admin", "team_admin", false);
	const game = (uid: string, id: string, match = 1): QueuedReport => ({
		type: "game", eventId, team_number: 4744, game_number: match, match_type: "qualification",
		scouter_id: uid, queue_id: id, autonomous_climb: true, traversal_level: "Level 2",
	});
	const ref = doc(a.db, "events", eventId, "teams", "4744", "games", "1");

	const first = game(a.uid, "first");
	await a.upload(first);
	const written = (await getDocFromServer(ref)).data()!;
	assert.equal(written.submission_id, "first");
	assert.equal(written.traversal_level, "Level 2");
	assert.ok(written.timestamp instanceof Timestamp);
	assert.equal((await getDocFromServer(doc(a.db, "events", eventId, "teams", "4744"))).data()?.team_number, 4744);
	console.log("PASS: match report and parent team saved atomically");

	await a.upload(first);
	const retried = (await getDocFromServer(ref)).data()!;
	assert.equal(retried.timestamp.toMillis(), written.timestamp.toMillis());
	await assert.rejects(b.upload(game(b.uid, "duplicate")), /already exists/);
	assert.equal((await getDocFromServer(ref)).data()?.submission_id, "first");
	console.log("PASS: idempotent replay and duplicate protection");
	// Assert ordinary scouter clients cannot alter a completed report or another user's profile.
	const assertDenied = (err: unknown) => (err as {code?: string}).code === "permission-denied";
	await assert.rejects(updateDoc(ref, {traversal_level: "Level 3"}), assertDenied);
	await assert.rejects(updateDoc(doc(a.db, "users", b.uid), {name: "changed"}), assertDenied);
	await updateDoc(doc(a.db, "users", a.uid), {name: "Scout A Updated"});
	console.log("PASS: completed match reports and other users' profiles are protected; own name edit works");

	const simultaneous = await Promise.allSettled([a.upload(game(a.uid, "race-a", 2)), b.upload(game(b.uid, "race-b", 2))]);
	assert.equal(simultaneous.filter(result => result.status === "fulfilled").length, 1);
	assert.equal(simultaneous.filter(result => result.status === "rejected").length, 1);
	console.log("PASS: concurrent reports cannot overwrite each other");

	await a.upload({...game(a.uid, "practice"), match_type: "practice"});
	assert.ok((await getDocFromServer(doc(a.db, "events", eventId, "teams", "4744", "practiceGames", "1"))).exists());
	console.log("PASS: practice reports isolated from qualification reports");

	await assert.rejects(inactive.upload(game(inactive.uid, "inactive", 3)), /Not active/);
	await assert.rejects(b.upload(game(a.uid, "other-account", 3)), /original scouter/);
	await event.update({active: false});
	await assert.rejects(a.upload(game(a.uid, "closed", 3)), /closed/);
	await event.update({active: true});
	await a.upload(game(a.uid, "closed", 3));
	console.log("PASS: inactive/closed/other-account reports rejected; retry after reopening succeeds");

	const pit: QueuedReport = {type: "pit", eventId, team_number: 1690, scouter_id: a.uid, queue_id: "pit", max_ball_capacity: 10, queued_at: Date.now()};
	await a.upload(pit);
	const pitRef = doc(a.db, "events", eventId, "pit", "1690");
	assert.equal((await getDocFromServer(pitRef)).data()?.max_ball_capacity, 10);
	await a.upload(pit);
	await assert.rejects(b.upload({...pit, scouter_id: b.uid, queue_id: "older-pit", queued_at: 1}), /newer pit report/);
	await admin.upload({...pit, scouter_id: admin.uid, queue_id: "admin-pit", queued_at: Date.now() + 1000, max_ball_capacity: 12});
	assert.equal((await getDocFromServer(pitRef)).data()?.max_ball_capacity, 12);
	console.log("PASS: pit reports, stale edit protection, and team-admin pit editing");

	const capacityRef = doc(admin.db, "events", eventId, "pit", "4744");
	assert.equal((await getDocFromServer(capacityRef)).exists(), false);
	await saveTeamHopperCapacity(admin.db, eventId, "4744", "20", admin.uid);
	const capacityOnly = (await getDocFromServer(capacityRef)).data()!;
	assert.equal(capacityOnly.max_ball_capacity, 20);
	assert.equal(capacityOnly.defense_notes, undefined);
	const shotReport = {teleop_fuel_scored: [{shotPct: 75, missCount: 2}], traversal_level: "Level 2"};
	assert.equal(new Game(games[2026]!, shotReport).isScoreComplete, false);
	const scored = new Game(games[2026]!, {...shotReport, ...capacityOnly});
	assert.equal(scored.totalScore, 33);
	assert.equal(scored.isScoreComplete, true);
	await updateDoc(capacityRef, {defense_notes: "Strong defense", goes_under_the_trench: true});
	await saveTeamHopperCapacity(admin.db, eventId, "4744", 30, admin.uid);
	const updatedCapacity = (await getDocFromServer(capacityRef)).data()!;
	assert.equal(updatedCapacity.max_ball_capacity, 30);
	assert.equal(updatedCapacity.defense_notes, "Strong defense");
	assert.equal(updatedCapacity.goes_under_the_trench, true);
	for (const invalid of ["", "0", "-5", "1.5", "Infinity", "abc"]) {
		await assert.rejects(saveTeamHopperCapacity(admin.db, eventId, "4744", invalid, admin.uid), /positive whole number/);
	}
	await assert.rejects(saveTeamHopperCapacity(inactive.db, eventId, "4744", 40, inactive.uid), assertDenied);
	await event.update({active: false});
	await assert.rejects(saveTeamHopperCapacity(admin.db, eventId, "4744", 40, admin.uid), assertDenied);
	await event.update({active: true});
	await saveTeamHopperCapacity(admin.db, eventId, "4744", 40, admin.uid);
	assert.equal((await getDocFromServer(capacityRef)).data()?.max_ball_capacity, 40);
	await assert.rejects(a.upload({...pit, team_number: 4744, queue_id: "stale-after-capacity", queued_at: 1}), /newer pit report/);
	console.log("PASS: capacity-only scoring, preserved pit fields, validation, write permissions, and retry");
} finally {
	await Promise.all(clients.map(async ({app, db}) => { await terminate(db); await deleteApp(app); }));
	await adminDb.terminate();
	await deleteAdmin(adminApp);
}
