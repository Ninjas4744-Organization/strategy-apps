import {File, Paths} from "expo-file-system";
import {requireOptionalNativeModule} from "expo";
import {Platform, Share} from "react-native";
import {shareNativeAssignmentFile} from "./native-assignment-sharing";

export async function shareAssignmentFile(filename: string, contents: string | Uint8Array, mimeType: string): Promise<"shared" | "downloaded" | "cancelled"> {
	return shareNativeAssignmentFile({
		platform: Platform.OS,
		hasExpoSharing: () => !!requireOptionalNativeModule("ExpoSharing"),
		loadExpoSharing: () => import("expo-sharing"),
		writeFile: (name, data) => {
			const file = new File(Paths.cache, name);
			file.create({overwrite: true});
			file.write(data);
			return file.uri;
		},
		shareIosFile: async uri => {
			const result = await Share.share({url: uri}, {subject: "Scouting assignments"});
			return result.action === Share.dismissedAction ? "cancelled" : "shared";
		},
	}, filename, contents, mimeType);
}
