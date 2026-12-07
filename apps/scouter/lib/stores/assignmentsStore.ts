import {action, computed, makeObservable, observable, runInAction} from "mobx";
import {collection, deleteDoc, doc, query, serverTimestamp, setDoc, where} from "firebase/firestore";
import {type Subscription} from "rxjs";
import {showSnackbar} from "@ninjas-strategy/ui";
import {db} from "@/lib/firebase/firestore";
import {Assignment} from "@/lib/models/Assignment";
import userStore from "@/lib/stores/userStore";
import {observeCollection} from "@/lib/utilities";
import {observeCachedCollection, type CachedCollectionDoc} from "@/lib/firebase/scoutingCache";
import {DEMO_EVENT_ID, DEMO_SCOUT_ID, DEMO_TEAM, demoData} from "@/lib/demo/data";
import {assignmentIdFor, canDrawMatch, type DrawMatch} from "@/lib/assignment-draw";
import {saveAssignmentDraw} from "@/lib/firebase/assignment-draw";

type Assignments = {
	[assignmentId: string]: Assignment;
};

export type AssignmentInput = {
	teamNumber: string;
	matchNumber: string;
	scouterId: string;
	scouterName: string;
};

const normalizeAssignment = (assignment: AssignmentInput): AssignmentInput => ({
	...assignment,
	matchNumber: assignment.matchNumber.trim(),
	teamNumber: assignment.teamNumber.trim(),
});

const logFirebaseError = (label: string, error: unknown, context: Record<string, unknown> = {}) => {
	const firebaseError = error as {code?: string; message?: string; name?: string; stack?: string};
	console.error(`[AssignmentsStore] ${label}`, {
		code: firebaseError?.code,
		message: firebaseError?.message,
		name: firebaseError?.name,
		context,
		error,
		stack: firebaseError?.stack,
	});
};

class AssignmentsStore {
	isLoading: boolean = false;
	error: string | null = null;
	isSavingDraw: boolean = false;
	assignments: Assignments = {};
	private subscription: Subscription | null = null;
	private subscribedEventId: string | null = null;

	constructor() {
		makeObservable(this, {
			isLoading: observable,
			error: observable,
			isSavingDraw: observable,
			assignments: observable.ref,
			subscribeForEvent: action.bound,
			subscribeForScouter: action.bound,
			unsubscribe: action.bound,
			reset: action.bound,
			applyAssignments: action.bound,
			createAssignment: action.bound,
			createDraw: action.bound,
			updateAssignment: action.bound,
			deleteAssignment: action.bound,
			assignmentsList: computed,
		});
	}

	reset() {
		this.assignments = {};
		this.isLoading = false;
		this.error = null;
		this.subscribedEventId = null;
	}

	applyAssignments(eventId: string, docs: CachedCollectionDoc[]) {
		const nextAssignments: Assignments = {};
		for (const assignmentDoc of docs) {
			const assignment = Assignment.fromMap(assignmentDoc.id, eventId, assignmentDoc.data());
			nextAssignments[assignment.id] = assignment;
		}
		this.assignments = nextAssignments;
		this.isLoading = false;
		this.error = null;
	}

	subscribeForEvent(eventId: string) {
		console.log('[AssignmentsStore] subscribeForEvent:start', {
			eventId,
			userId: userStore.user?.uid,
			userType: userStore.userData?.type,
			userTeam: userStore.userData?.team,
		});
		this.unsubscribe();
		if (!eventId) {
			this.reset();
			return;
		}

		this.subscribedEventId = eventId;
		this.isLoading = true;
		if (userStore.isDemo) {
			if (eventId !== DEMO_EVENT_ID) {
				this.reset();
				return;
			}
			this.subscription = demoData.observe("assignments").subscribe(docs => runInAction(() => this.applyAssignments(eventId, docs)));
			return;
		}
		if (!userStore.user || !userStore.userData || eventId === DEMO_EVENT_ID) {
			this.reset();
			return;
		}
		const assignmentsCollection = collection(db, 'events', eventId, 'assignments');
		const assignmentsRef = userStore.userData?.type === 'app_admin'
			? query(assignmentsCollection)
			: query(assignmentsCollection, where('owning_team', '==', userStore.userData?.team));

		this.subscription = observeCollection(assignmentsRef).subscribe({
			next: assignments => {
				console.log('[AssignmentsStore] subscribeForEvent:success', {
					eventId,
					count: assignments.length,
				});
				runInAction(() => this.applyAssignments(eventId, assignments));
			},
			error: error => {
				logFirebaseError('subscribeForEvent:error', error, {
					eventId,
					userId: userStore.user?.uid,
					userType: userStore.userData?.type,
					userTeam: userStore.userData?.team,
				});
				showSnackbar(`Failed to load assignments: ${error.message}`);
				runInAction(() => {
					this.reset();
					this.error = error.message;
				});
			},
		});
	}

	subscribeForScouter(eventId: string) {
		console.log('[AssignmentsStore] subscribeForScouter:start', {
			eventId,
			userId: userStore.user?.uid,
			userType: userStore.userData?.type,
			userTeam: userStore.userData?.team,
		});
		this.unsubscribe();
		if (userStore.isDemo) {
			if (eventId === DEMO_EVENT_ID) this.subscription = demoData.observe("assignments").subscribe(docs => runInAction(() => this.applyAssignments(eventId, docs.filter(doc => doc.data().scouter_id === DEMO_SCOUT_ID))));
			return;
		}
		const scouterId = userStore.user?.uid;
		if (!eventId || !scouterId || eventId === DEMO_EVENT_ID) {
			this.reset();
			return;
		}

		this.subscribedEventId = eventId;
		this.isLoading = true;
		const assignmentsRef = query(
			collection(db, 'events', eventId, 'assignments'),
			where('scouter_id', '==', scouterId),
		);

		this.subscription = observeCachedCollection(assignmentsRef, scouterId, `assignments:${eventId}`).subscribe({
			next: assignments => {
				console.log('[AssignmentsStore] subscribeForScouter:success', {
					eventId,
					scouterId,
					count: assignments.length,
				});
				runInAction(() => this.applyAssignments(eventId, assignments));
			},
			error: error => {
				logFirebaseError('subscribeForScouter:error', error, {
					eventId,
					scouterId,
					userType: userStore.userData?.type,
					userTeam: userStore.userData?.team,
				});
				showSnackbar(`Failed to load your assignments: ${error.message}`);
				runInAction(() => this.reset());
			},
		});
	}

	unsubscribe() {
		if (this.subscription) {
			this.subscription.unsubscribe();
		}
		this.subscription = null;
		this.reset();
	}

	async createAssignment(eventId: string, assignment: AssignmentInput) {
		const normalizedAssignment = normalizeAssignment(assignment);
		console.log('[AssignmentsStore] createAssignment:start', {
			eventId,
			assignment: normalizedAssignment,
			userId: userStore.user?.uid,
			userType: userStore.userData?.type,
			userTeam: userStore.userData?.team,
		});
		if (!userStore.user && !userStore.isDemo) {
			showSnackbar('You must be signed in to create assignments');
			return;
		}
		if (!userStore.userData && !userStore.isDemo) {
			showSnackbar('Your user profile is still loading');
			return;
		}
		if (!normalizedAssignment.matchNumber || !normalizedAssignment.teamNumber) {
			showSnackbar('Choose both a match number and team');
			return;
		}
		if (this.hasRobotAssignment(normalizedAssignment.matchNumber, normalizedAssignment.teamNumber)) {
			showSnackbar(`Team ${normalizedAssignment.teamNumber} is already assigned for match ${normalizedAssignment.matchNumber}`);
			return;
		}
		if (this.hasScouterAssignment(normalizedAssignment.matchNumber, normalizedAssignment.scouterId)) {
			showSnackbar(`${normalizedAssignment.scouterName} is already assigned for match ${normalizedAssignment.matchNumber}`);
			return;
		}
		if (userStore.isDemo) {
			if (eventId === DEMO_EVENT_ID) {
				demoData.setAssignment(assignmentIdFor(normalizedAssignment.matchNumber, normalizedAssignment.teamNumber), {
					owning_team: DEMO_TEAM, team_number: normalizedAssignment.teamNumber, match_number: normalizedAssignment.matchNumber,
					scouter_id: normalizedAssignment.scouterId, scouter_name: normalizedAssignment.scouterName,
				});
				showSnackbar('Demo assignment created locally.');
			}
			return;
		}
		if (!userStore.user || !userStore.userData || eventId === DEMO_EVENT_ID) return;

		try {
			const assignmentRef = doc(db, 'events', eventId, 'assignments', assignmentIdFor(normalizedAssignment.matchNumber, normalizedAssignment.teamNumber));
			const assignmentDoc = {
				owning_team: userStore.userData.team,
				team_number: normalizedAssignment.teamNumber,
				match_number: normalizedAssignment.matchNumber,
				scouter_id: normalizedAssignment.scouterId,
				scouter_name: normalizedAssignment.scouterName,
				created_by: userStore.user.uid,
				created_at: serverTimestamp(),
				updated_at: serverTimestamp(),
				notified_at: null,
				last_nexus_status: null,
				nexus_data_as_of_time: null,
				notification_result: null,
				notification_error: null,
			};

			console.log('[AssignmentsStore] createAssignment:writing', {
				eventId,
				assignmentId: assignmentRef.id,
				path: assignmentRef.path,
				assignmentDoc,
			});
			await setDoc(assignmentRef, assignmentDoc);
			console.log('[AssignmentsStore] createAssignment:success', {
				eventId,
				assignmentId: assignmentRef.id,
			});
			showSnackbar('Assignment created');
		} catch (e) {
			logFirebaseError('createAssignment:error', e, {
				eventId,
				assignment: normalizedAssignment,
				userId: userStore.user?.uid,
				userType: userStore.userData?.type,
				userTeam: userStore.userData?.team,
			});
			showSnackbar(`Failed to create assignment: ${e}`);
		}
	}

	async createDraw(eventId: string, inputs: AssignmentInput[], matches: DrawMatch[]): Promise<{savedCount: number; error?: string}> {
		if (this.isSavingDraw || this.isLoading || this.error || this.subscribedEventId !== eventId) {
			return {savedCount: 0, error: 'Wait for assignments to load, then try again.'};
		}
		if ((!userStore.isDemo && (!userStore.isAdmin || !userStore.user || !userStore.userData))
			|| (eventId === DEMO_EVENT_ID) !== userStore.isDemo) {
			return {savedCount: 0, error: 'An administrator must be signed in to save a draw.'};
		}
		const assignments = inputs.map(normalizeAssignment);
		const robots = new Set<string>();
		const people = new Set<string>();
		for (const slot of assignments) {
			const robotKey = `${slot.matchNumber}:${slot.teamNumber}`;
			const personKey = `${slot.matchNumber}:${slot.scouterId}`;
			const match = matches.find(item => item.matchNumber === slot.matchNumber);
			if (!slot.scouterId || !match || !canDrawMatch(match)
				|| ![...match.redTeams, ...match.blueTeams].includes(slot.teamNumber)
				|| robots.has(robotKey) || people.has(personKey)
				|| this.hasRobotAssignment(slot.matchNumber, slot.teamNumber)
				|| this.hasScouterAssignment(slot.matchNumber, slot.scouterId)) {
				return {savedCount: 0, error: 'The schedule or assignments changed. Generate a new preview.'};
			}
			robots.add(robotKey);
			people.add(personKey);
		}
		if (!assignments.length) return {savedCount: 0, error: 'There are no new assignments to save.'};
		this.isSavingDraw = true;
		let savedCount = 0;
		const team = userStore.isDemo ? DEMO_TEAM : userStore.userData!.team;
		const creator = userStore.user?.uid ?? DEMO_SCOUT_ID;
		try {
			if (userStore.isDemo) {
				for (const slot of assignments) {
					demoData.setAssignment(assignmentIdFor(slot.matchNumber, slot.teamNumber), {
						owning_team: team, team_number: slot.teamNumber, match_number: slot.matchNumber,
						scouter_id: slot.scouterId, scouter_name: slot.scouterName,
					});
					savedCount++;
				}
			} else {
				await saveAssignmentDraw(db, eventId, assignments, matches, team, creator, this.assignmentsList, count => {
					savedCount = count;
				});
			}
			showSnackbar(`${savedCount} ${userStore.isDemo ? 'demo ' : ''}assignments saved`);
			return {savedCount};
		} catch (error) {
			logFirebaseError('createDraw:error', error, {eventId, savedCount, total: assignments.length});
			return {savedCount, error: `${savedCount} of ${assignments.length} saved. ${error instanceof Error ? error.message : 'Saving failed. Check your connection and try again.'}`};
		} finally {
			runInAction(() => {
				this.isSavingDraw = false;
			});
		}
	}

	async updateAssignment(eventId: string, assignmentId: string, assignment: AssignmentInput) {
		const normalizedAssignment = normalizeAssignment(assignment);
		if (this.hasRobotAssignment(normalizedAssignment.matchNumber, normalizedAssignment.teamNumber, assignmentId)) {
			showSnackbar(`Team ${normalizedAssignment.teamNumber} is already assigned for match ${normalizedAssignment.matchNumber}`);
			return;
		}
		if (this.hasScouterAssignment(normalizedAssignment.matchNumber, normalizedAssignment.scouterId, assignmentId)) {
			showSnackbar(`${normalizedAssignment.scouterName} is already assigned for match ${normalizedAssignment.matchNumber}`);
			return;
		}
		if (userStore.isDemo) {
			if (eventId === DEMO_EVENT_ID) demoData.setAssignment(assignmentId, {
				team_number: normalizedAssignment.teamNumber, match_number: normalizedAssignment.matchNumber,
				scouter_id: normalizedAssignment.scouterId, scouter_name: normalizedAssignment.scouterName,
			});
			return;
		}
		if (!userStore.user || eventId === DEMO_EVENT_ID) return;

		try {
			const assignmentRef = doc(db, 'events', eventId, 'assignments', assignmentId);
			const assignmentDoc = {
				team_number: normalizedAssignment.teamNumber,
				match_number: normalizedAssignment.matchNumber,
				scouter_id: normalizedAssignment.scouterId,
				scouter_name: normalizedAssignment.scouterName,
				updated_at: serverTimestamp(),
				notified_at: null,
				last_nexus_status: null,
				nexus_data_as_of_time: null,
				notification_result: null,
				notification_error: null,
			};
			console.log('[AssignmentsStore] updateAssignment:writing', {
				eventId,
				assignmentId,
				path: assignmentRef.path,
				assignmentDoc,
			});
			await setDoc(assignmentRef, assignmentDoc, {merge: true});
			console.log('[AssignmentsStore] updateAssignment:success', {eventId, assignmentId});
			showSnackbar('Assignment updated');
		} catch (e) {
			logFirebaseError('updateAssignment:error', e, {
				eventId,
				assignmentId,
				assignment: normalizedAssignment,
			});
			showSnackbar(`Failed to update assignment: ${e}`);
		}
	}

	async deleteAssignment(eventId: string, assignmentId: string) {
		if (userStore.isDemo) {
			if (eventId === DEMO_EVENT_ID) demoData.setAssignment(assignmentId, null);
			return;
		}
		if (!userStore.user || eventId === DEMO_EVENT_ID) return;
		try {
			console.log('[AssignmentsStore] deleteAssignment:start', {eventId, assignmentId});
			await deleteDoc(doc(db, 'events', eventId, 'assignments', assignmentId));
			console.log('[AssignmentsStore] deleteAssignment:success', {eventId, assignmentId});
			showSnackbar('Assignment removed');
		} catch (e) {
			logFirebaseError('deleteAssignment:error', e, {eventId, assignmentId});
			showSnackbar(`Failed to remove assignment: ${e}`);
		}
	}

	get assignmentsList() {
		return Object.values(this.assignments)
			.sort((a, b) => Number(a.matchNumber) - Number(b.matchNumber));
	}

	private hasRobotAssignment(matchNumber: string, teamNumber: string, excludingAssignmentId?: string) {
		return this.assignmentsList.some(assignment =>
			assignment.id !== excludingAssignmentId
			&& assignment.matchNumber === matchNumber
			&& assignment.teamNumber === teamNumber
		);
	}

	private hasScouterAssignment(matchNumber: string, scouterId: string, excludingAssignmentId?: string) {
		return this.assignmentsList.some(assignment =>
			assignment.id !== excludingAssignmentId
			&& assignment.matchNumber === matchNumber
			&& assignment.scouterId === scouterId
		);
	}
}

const assignmentsStore = new AssignmentsStore();
export default assignmentsStore;
