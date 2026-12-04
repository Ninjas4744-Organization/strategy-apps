import AsyncStorage from "@react-native-async-storage/async-storage";
import {MatchDraftStorage, PitDraftStorage} from "../matchDraft";
import {shouldUseFirebaseEmulator} from "./emulator";
import {db} from "./firestore";

const namespace = `${db.app.options.projectId ?? 'scouter'}:${shouldUseFirebaseEmulator ? 'emulator' : 'live'}`;
export const matchDraftStorage = new MatchDraftStorage(AsyncStorage, namespace);
export const pitDraftStorage = new PitDraftStorage(AsyncStorage, namespace);
