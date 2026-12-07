import {Asset} from "expo-asset";
import {File} from "expo-file-system";

let fontPromise: Promise<Uint8Array> | undefined;
export function loadAssignmentPdfFont(): Promise<Uint8Array> {
	fontPromise ??= (async () => {
		const asset = Asset.fromModule(require("../assets/fonts/NotoSansHebrew-Regular.ttf"));
		await asset.downloadAsync();
		return new File(asset.localUri ?? asset.uri).bytes();
	})().catch(error => {
		fontPromise = undefined;
		throw error;
	});
	return fontPromise;
}
