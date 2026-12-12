import {action, computed, makeObservable, observable, runInAction} from "mobx";
import {auth, createUserWithEmailAndPassword, onAuthStateChanged, signInWithEmailAndPassword, signOut as fbSignOut} from "../firebase/auth";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {User, UserCredential} from "firebase/auth";
import {doc} from "firebase/firestore";
import {db} from "@/lib/firebase/firestore";
import {UserData} from "@/lib/interfaces/UserData";
import {UserType} from "@/lib/interfaces/UserType";
import {Subscription} from "rxjs";
import {observeCachedDoc, type CachedDoc} from "@/lib/firebase/scoutingCache";
import {demoData} from "@/lib/demo/data";

import {clearVisionCache} from '@/lib/vision/client';

const DEMO_SESSION_KEY = "scouter:local-demo:v1";

class UserStore {
	user: User | null = null;
	isLoading: boolean = true;
	isProfileLoading: boolean = false;
	isRegistering = false;
	private demoSessionId: string | null = null;
	private initialAuth = true;

	userData: UserData | null = null;
	private subscription: Subscription | null = null;
	private subscribedUserId: string | null = null;

	constructor() {
		makeObservable<this, "demoSessionId" | "enterDemo">(this, {
			user: observable.ref,
			demoSessionId: observable,
			enterDemo: action.bound,
			isDemo: computed,
			sessionId: computed,
			isLoading: observable,
			isProfileLoading: observable,
			isRegistering: observable,
			setRegistering: action.bound,
			userData: observable.ref,
			listenToAuthChanges: action.bound,
			signUp: action.bound,
			signIn: action.bound,
			demoSignIn: action.bound,
			signOut: action.bound,
			isConnected: computed,
			subscribe: action.bound,
			unsubscribe: action.bound,
			applyUserProfile: action.bound,
			isAdmin: computed,
			isAppAdmin: computed,
		});
		this.listenToAuthChanges();
	}

	listenToAuthChanges() {
		onAuthStateChanged(auth, async (u) => {
			if (this.user?.uid && this.user.uid !== u?.uid) void clearVisionCache(AsyncStorage, this.user.uid).catch(() => {});
			const initial = this.initialAuth;
			this.initialAuth = false;
			// Migrate old installed clients out of anonymous Firebase auth. Never
			// use a legacy anonymous user to read profiles or private collections.
			if (u?.isAnonymous) {
				try {
					await this.demoSignIn();
				} catch {
					runInAction(() => {
						this.user = null;
						this.isLoading = false;
					});
				}
				return;
			}
			if (!u && initial) {
				const saved = await AsyncStorage.getItem(DEMO_SESSION_KEY).catch(() => null);
				if (auth.currentUser) return;
				if (saved === "active") this.enterDemo();
			}
			runInAction(() => {
				if (this.user?.uid !== u?.uid) {
					this.unsubscribe();
					this.userData = null;
				}
				this.user = u;
				if (u) this.demoSessionId = null;
				this.isLoading = false;
				if (u && this.subscribedUserId !== u.uid) this.isProfileLoading = true;
			});
			if (u) void AsyncStorage.removeItem(DEMO_SESSION_KEY).catch(() => {});
		});
	}

	setRegistering(value: boolean) {
		this.isRegistering = value;
	}

	async signUp(email: string, password: string): Promise<UserCredential> {
		return await createUserWithEmailAndPassword(auth, email, password);
	}

	async signIn(email: string, password: string): Promise<void> {
		const credential = await signInWithEmailAndPassword(auth, email, password);
		runInAction(() => {
			if (this.user?.uid !== credential.user.uid) {
				this.unsubscribe();
			}
			this.user = credential.user;
			this.demoSessionId = null;
			this.isLoading = false;
			if (!credential.user.isAnonymous && this.subscribedUserId !== credential.user.uid) this.isProfileLoading = true;
		});
	}

	async demoSignIn(): Promise<void> {
		if (auth.currentUser) await fbSignOut(auth);
		await AsyncStorage.setItem(DEMO_SESSION_KEY, "active").catch(() => {});
		// An account may have signed in from another browser tab meanwhile.
		if (auth.currentUser) return;
		this.enterDemo();
	}

	private enterDemo() {
		if (this.isDemo) return;
		this.unsubscribe();
		this.user = null;
		demoData.reset();
		this.demoSessionId = `local-demo-${Date.now()}-${Math.random().toString(36).slice(2)}`;
		this.isLoading = false;
	}

	async signOut(): Promise<void> {
		if (this.isDemo) {
			await AsyncStorage.removeItem(DEMO_SESSION_KEY).catch(() => {});
			runInAction(() => {
				this.unsubscribe();
				this.user = null;
				this.demoSessionId = null;
			});
			return;
		}
		const previousUid = this.user?.uid;
		await fbSignOut(auth);
		if (previousUid) await clearVisionCache(AsyncStorage, previousUid).catch(() => {});
		runInAction(() => {
			this.unsubscribe();
			this.user = null;
		});
	}

	get isConnected(): boolean {
		return !!this.user || this.isDemo;
	}

	get isDemo(): boolean {
		return this.demoSessionId !== null;
	}

	// A demo session has a local draft owner, never a fake Firebase User.
	get sessionId(): string | null {
		return this.user?.uid ?? this.demoSessionId;
	}

	subscribe() {
		if (this.subscription) {
			this.subscription.unsubscribe();
		}

		if (!this.user) {
			this.userData = null;
			this.isProfileLoading = false;
			this.subscribedUserId = null;
			return;
		}

		const userId = this.user.uid;
		this.subscribedUserId = userId;
		this.isProfileLoading = true;

		const userRef = doc(db, 'users', userId);

		const $user = observeCachedDoc(userRef, userId);

		this.subscription = $user.subscribe({
			next: user => {
				runInAction(() => this.applyUserProfile(userId, user));
			},
			error: error => {
				console.error('Failed to load user profile', error);
				runInAction(() => {
					if (this.subscribedUserId !== userId) {
						return;
					}

					this.userData = null;
					this.isProfileLoading = false;
				});
			},
		});
	}

	applyUserProfile(userId: string, user: CachedDoc) {
		if (this.subscribedUserId !== userId) {
			return;
		}

		if (user.exists()) {
			this.userData = user.data() as UserData;
		} else {
			this.userData = null;
		}
		this.isProfileLoading = false;
	}

	unsubscribe() {
		if (this.subscription) {
			this.subscription.unsubscribe();
		}
		this.subscription = null;
		this.subscribedUserId = null;
		this.userData = null;
		this.isProfileLoading = false;
	}

	get isAdmin() {
		if (!this.userData)
			return false;
		return this.userData.type !== UserType.SCOUTER;
	}

	get isAppAdmin() {
		if (!this.userData)
			return false;
		return this.userData.type === UserType.APP_ADMIN;
	}
}

const userStore = new UserStore();
export default userStore;
