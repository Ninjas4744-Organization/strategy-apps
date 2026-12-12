import AsyncStorage from '@react-native-async-storage/async-storage';
import {auth} from '@/lib/firebase/auth';
import {authorizedFetch, cachedVisionTeam, loadVisionTeam, VisionAccessError, clearVisionCache} from './client';

export const visionApiUrl = (process.env.EXPO_PUBLIC_VISION_API_URL || '').replace(/\/$/, '');
export async function cachedTeam(event: string, team: number) {
	const uid = auth.currentUser?.uid;
	return uid && visionApiUrl ? cachedVisionTeam(AsyncStorage, visionApiUrl, uid, event, team) : null;
}
export async function loadTeam(event: string, team: number) {
	const session = auth.currentUser;
	if (!session || !visionApiUrl) throw new Error('Video analysis is not available.');
	return loadVisionTeam({base: visionApiUrl, event, team, session, storage: AsyncStorage,
		active: () => auth.currentUser?.uid === session.uid});
}
export async function visionRequest(path: string, init?: RequestInit) {
	const session = auth.currentUser;
	if (!session || !visionApiUrl) throw new Error('Video analysis is not available.');
	try {
		const result = await authorizedFetch(visionApiUrl, path, session, fetch, init);
		if (auth.currentUser?.uid !== session.uid) throw new VisionAccessError('Session changed');
		return result;
	} catch (error) {
		if (error instanceof VisionAccessError) await clearVisionCache(AsyncStorage, session.uid).catch(() => {});
		throw error;
	}
}
