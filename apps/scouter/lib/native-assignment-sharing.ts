export class AssignmentSharingUnavailableError extends Error {
	constructor() {
		super("Direct file sharing needs a newer Android app build. You can export and share this file from the website.");
		this.name = "AssignmentSharingUnavailableError";
	}
}

export const assignmentWebExportUrl = (eventId: string) =>
	`https://scouting.davinci4744.com/admin/${encodeURIComponent(eventId)}/assignments`;

type NativeSharingServices = {
	platform: string;
	hasExpoSharing: () => boolean;
	writeFile: (filename: string, contents: string | Uint8Array) => string;
	shareIosFile: (uri: string) => Promise<"shared" | "cancelled">;
	loadExpoSharing: () => Promise<{
		isAvailableAsync: () => Promise<boolean>;
		shareAsync: (uri: string, options: {mimeType: string; UTI: string; dialogTitle: string}) => Promise<void>;
	}>;
};

// Runtime 0.6 predates ExpoSharing. Never import that module until its native binding exists.
export async function shareNativeAssignmentFile(services: NativeSharingServices, filename: string, contents: string | Uint8Array, mimeType: string): Promise<"shared" | "cancelled"> {
	if (!services.hasExpoSharing()) {
		if (services.platform !== "ios") throw new AssignmentSharingUnavailableError();
		return services.shareIosFile(services.writeFile(filename, contents));
	}
	const sharing = await services.loadExpoSharing();
	if (!await sharing.isAvailableAsync()) throw new Error("File sharing is unavailable on this device.");
	await sharing.shareAsync(services.writeFile(filename, contents), {
		mimeType,
		UTI: mimeType === "application/pdf" ? "com.adobe.pdf" : filename.endsWith(".csv") ? "public.comma-separated-values-text" : "public.plain-text",
		dialogTitle: "Share scouting assignments",
	});
	return "shared";
}
