import {File, Paths} from "expo-file-system";
import {isAvailableAsync, shareAsync} from "expo-sharing";

export async function shareAssignmentFile(filename: string, contents: string | Uint8Array, mimeType: string): Promise<"shared" | "downloaded" | "cancelled"> {
	if (!await isAvailableAsync()) throw new Error("File sharing is unavailable on this device.");
	const file = new File(Paths.cache, filename);
	file.create({overwrite: true});
	file.write(contents);
	await shareAsync(file.uri, {
		mimeType,
		UTI: mimeType === "application/pdf" ? "com.adobe.pdf" : filename.endsWith(".csv") ? "public.comma-separated-values-text" : "public.plain-text",
		dialogTitle: "Share scouting assignments",
	});
	return "shared";
}
