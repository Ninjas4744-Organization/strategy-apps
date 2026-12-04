import AsyncStorage from "@react-native-async-storage/async-storage";
import {MatchDraftStorage} from "../matchDraft";
import {shouldUseFirebaseEmulator} from "./emulator";
import {db} from "./firestore";

export const matchDraftStorage = new MatchDraftStorage(
	AsyncStorage,
	`${db.app.options.projectId ?? 'scouter'}:${shouldUseFirebaseEmulator ? 'emulator' : 'live'}`,
);
