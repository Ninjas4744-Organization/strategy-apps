import {Asset} from "expo-asset";

let fontPromise: Promise<Uint8Array> | undefined;
export function loadAssignmentPdfFont(): Promise<Uint8Array> {
	fontPromise ??= (async () => {
		const asset = Asset.fromModule(require("../assets/fonts/NotoSansHebrew-Regular.ttf"));
		const response = await fetch(asset.uri);
		if (!response.ok) throw new Error("Could not load the PDF font.");
		return new Uint8Array(await response.arrayBuffer());
	})().catch(error => {
		fontPromise = undefined;
		throw error;
	});
	return fontPromise;
}
