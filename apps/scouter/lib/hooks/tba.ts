import {useQuery} from "@tanstack/react-query";
import axios from "axios";
import {auth} from "@/lib/firebase/auth";
import {shouldUseFirebaseEmulator} from "@/lib/firebase/emulator";
import {Platform} from "react-native";

const TBA_PROXY = Platform.OS === "web" ? "/api/tba" : "https://scouting.davinci4744.com/api/tba";

// TBA credentials are server-only. Both clients use their Firebase session
// to access the same limited event-lookup endpoint.
export const TBA = async (endpoint: string) => {
	if (shouldUseFirebaseEmulator) throw new Error("External event lookup is disabled in the Firebase emulator.");
	const user = auth.currentUser;
	if (!user || user.isAnonymous) throw new Error("Sign in as an app administrator to look up events.");
	const token = await user.getIdToken();
	return axios.get(TBA_PROXY + endpoint, {
		timeout: 35000,
		headers: {Authorization: `Bearer ${token}`},
	});
};

export const useTBA = (endpoint: string) => {
	return useQuery({
		queryKey: ['tba' + endpoint],
		queryFn: () => TBA(endpoint),
	});
};
