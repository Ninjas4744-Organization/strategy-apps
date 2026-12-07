// Run only with `firebase emulators:exec` against an isolated demo project.
import assert from "node:assert/strict";
import {initializeApp, deleteApp} from "firebase/app";
import {getAuth, connectAuthEmulator, createUserWithEmailAndPassword} from "firebase/auth";
import {getFirestore, connectFirestoreEmulator, doc, getDocFromServer, setDoc, terminate, Timestamp} from "firebase/firestore";
import {initializeApp as initializeAdmin, deleteApp as deleteAdmin} from "firebase-admin/app";
import {getFirestore as getAdminFirestore} from "firebase-admin/firestore";
import {saveAssignmentDraw} from "../apps/scouter/lib/firebase/assignment-draw";
import {assignmentIdFor, type DrawMatch, type ScoutingSlot} from "../apps/scouter/lib/assignment-draw";

const projectId = process.env.GCLOUD_PROJECT ?? "demo-scouter-assignments";
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!projectId.startsWith("demo-") || !firestoreHost?.startsWith("127.0.0.1:") || !authHost?.startsWith("127.0.0.1:")) {
	throw new Error("Requires an isolated demo project and explicit localhost emulators.");
}
const [host, port] = firestoreHost.split(":");
const adminApp = initializeAdmin({projectId});
const adminDb = getAdminFirestore(adminApp);
const suffix = Date.now().toString();
const eventId = `assignment-test-${suffix}`;
const event = adminDb.doc(`events/${eventId}`);
const clients: {app: ReturnType<typeof initializeApp>; db: ReturnType<typeof getFirestore>}[] = [];

async function user(name: string, type = "scouter") {
	const app = initializeApp({apiKey: "demo-key", projectId, appId: "1:000000000000:web:demo"}, `${name}-${suffix}`);
	const auth = getAuth(app);
	connectAuthEmulator(auth, `http://${authHost}`, {disableWarnings: true});
	const db = getFirestore(app);
	connectFirestoreEmulator(db, host!, Number(port));
	clients.push({app, db});
	const {user: account} = await createUserWithEmailAndPassword(auth, `${name}-${suffix}@test.invalid`, "test-password");
	await adminDb.doc(`users/${account.uid}`).set({name, team: 4744, type});
	await event.collection("activeUsers").doc(account.uid).set({active: true});
	return {db, uid: account.uid};
}
const match = (number: number): DrawMatch => ({id: `qualification-${number}`, matchNumber: String(number), matchType: "qualification", status: "queued", redTeams: ["4744", "1690", "2910"], blueTeams: ["254", "4414", "2481"]});
async function seedMatch(number: number, status = "queued") {
	const m = match(number);
	await event.collection("matches").doc(m.id).set({match_number: m.matchNumber, match_type: m.matchType, status, red_teams: m.redTeams, blue_teams: m.blueTeams});
	return m;
}
const denied = (error: unknown) => (error as {code?: string}).code === "permission-denied";
try {
	await event.set({active: true, year: 2026});
	const admin = await user("Admin", "team_admin");
	const a = await user("ScoutA");
	const b = await user("ScoutB");
	const availability = {active: false, team: 4744, user_name: "ScoutA", user_type: "scouter", updated_by: admin.uid};
	const availabilityRef = doc(admin.db, "events", eventId, "activeUsers", a.uid);
	await setDoc(availabilityRef, availability);
	assert.equal((await getDocFromServer(availabilityRef)).data()?.active, false);
	await assert.rejects(setDoc(doc(a.db, "events", eventId, "activeUsers", a.uid), {...availability, active: true, updated_by: a.uid}), denied);
	await adminDb.doc("users/other-team-scout").set({name: "Other team", team: 1690, type: "scouter"});
	await assert.rejects(setDoc(doc(admin.db, "events", eventId, "activeUsers", "other-team-scout"), {...availability, team: 1690}), denied);
	await setDoc(availabilityRef, {...availability, active: true});
	console.log("PASS: team admins update their own team's availability; scouters and other-team changes are denied");
	const slot = (number: number, team = "4744", scouter = a): ScoutingSlot => ({matchNumber: String(number), teamNumber: team, scouterId: scouter.uid, scouterName: scouter === a ? "יובל" : "Scout B"});
	const ref = (number: number, team = "4744", db = admin.db) => doc(db, "events", eventId, "assignments", assignmentIdFor(String(number), team));
	const save = (slots: ScoutingSlot[], matches: DrawMatch[], progress?: (count: number) => void) => saveAssignmentDraw(admin.db, eventId, slots, matches, 4744, admin.uid, [], progress);

	const first = await seedMatch(1);
	assert.equal((await getDocFromServer(ref(1))).exists(), false);
	await assert.rejects(getDocFromServer(ref(1, "4744", a.db)), denied);
	assert.equal(await save([slot(1), slot(1, "1690", b)], [first]), 2);
	const written = (await getDocFromServer(ref(1))).data()!;
	assert.equal(written.scouter_name, "יובל");
	assert.equal(written.created_by, admin.uid);
	assert.ok(written.created_at instanceof Timestamp);
	assert.equal(written.notified_at, null);
	assert.equal((await getDocFromServer(ref(1, "4744", a.db))).data()?.scouter_id, a.uid);
	await assert.rejects(getDocFromServer(ref(1, "1690", a.db)), denied);
	await event.collection("assignments").doc("other-team").set({owning_team: 1690, scouter_id: "other-scout"});
	await assert.rejects(getDocFromServer(doc(admin.db, "events", eventId, "assignments", "other-team")), denied);
	console.log("PASS: team admin creates assignments; scouters see their own; other team data stays private");

	await assert.rejects(save([slot(1, "4744", b)], [first]), /Assignments changed/);
	await assert.rejects(save([slot(1, "2910")], [first]), /Assignments changed/);
	assert.equal((await getDocFromServer(ref(1))).data()?.scouter_id, a.uid);
	console.log("PASS: existing robots and busy scouters cannot be overwritten");

	const racing = await seedMatch(2);
	const outcomes = await Promise.allSettled([save([slot(2)], [racing]), save([slot(2, "1690")], [racing])]);
	assert.equal(outcomes.filter(result => result.status === "fulfilled").length, 1);
	assert.equal(outcomes.filter(result => result.status === "rejected").length, 1);
	console.log("PASS: concurrent draws cannot double-book a scouter");

	const changed = await seedMatch(3, "finished");
	await assert.rejects(save([slot(3)], [changed]), /schedule changed/);
	await seedMatch(3);
	await event.collection("activeUsers").doc(a.uid).update({active: false});
	await assert.rejects(save([slot(3)], [changed]), /no longer active/);
	await event.collection("activeUsers").doc(a.uid).update({active: true});
	await save([slot(3)], [changed]);
	const fourth = await seedMatch(4);
	await assert.rejects(saveAssignmentDraw(a.db, eventId, [slot(4)], [fourth], 4744, a.uid, []), denied);
	console.log("PASS: schedule and participation changes stop stale draws; retry works; scouters cannot save draws");

	const many = await Promise.all(Array.from({length: 61}, (_, i) => seedMatch(i + 10, i === 60 ? "finished" : "queued")));
	const crew = [a.uid, b.uid, "peer-1", "peer-2", "peer-3", "peer-4"];
	await Promise.all(crew.slice(2).map(id => event.collection("activeUsers").doc(id).set({active: true})));
	const fullMatch = (item: DrawMatch) => [...item.redTeams, ...item.blueTeams].map((team, i) => ({matchNumber: item.matchNumber, teamNumber: team, scouterId: crew[i], scouterName: `Scout ${i}`}));
	const progress: number[] = [];
	await assert.rejects(save(many.flatMap(fullMatch), many, count => progress.push(count)), /schedule changed/);
	assert.deepEqual(progress, [360]);
	assert.equal((await getDocFromServer(ref(69))).exists(), true);
	assert.equal((await getDocFromServer(ref(70))).exists(), false);
	await seedMatch(70);
	assert.equal(await save(fullMatch(match(70)), [match(70)]), 6);
	console.log("PASS: large draws commit in chunks, report partial progress and recover without overwriting saved assignments");
} finally {
	await Promise.all(clients.map(async ({app, db}) => { await terminate(db); await deleteApp(app); }));
	await adminDb.terminate();
	await deleteAdmin(adminApp);
}
