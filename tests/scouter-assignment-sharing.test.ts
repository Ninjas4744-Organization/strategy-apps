import {describe, expect, test} from "bun:test";
import {AssignmentSharingUnavailableError, assignmentWebExportUrl, shareNativeAssignmentFile} from "../apps/scouter/lib/native-assignment-sharing";

describe("assignment sharing on installed Expo runtimes", () => {
	test("legacy iOS shares the actual file without importing the missing ExpoSharing module", async () => {
		const calls: string[] = [];
		const bytes = new Uint8Array([37, 80, 68, 70]);
		const result = await shareNativeAssignmentFile({
			platform: "ios", hasExpoSharing: () => false,
			writeFile: (name, data) => {
				expect(data).toBe(bytes);
				return `file:///cache/${name}`;
			},
			shareIosFile: async uri => { calls.push(uri); return "shared"; },
			loadExpoSharing: async () => { throw new Error("Module must not load on the legacy runtime"); },
		}, "schedule.pdf", bytes, "application/pdf");
		expect(result).toBe("shared");
		expect(calls).toEqual(["file:///cache/schedule.pdf"]);
	});

	test("legacy Android offers the web route before loading or writing an unsupported file", async () => {
		await expect(shareNativeAssignmentFile({
			platform: "android", hasExpoSharing: () => false,
			writeFile: () => { throw new Error("Must not write"); },
			shareIosFile: async () => { throw new Error("Must not open iOS share"); },
			loadExpoSharing: async () => { throw new Error("Must not import missing module"); },
		}, "schedule.pdf", new Uint8Array(), "application/pdf")).rejects.toBeInstanceOf(AssignmentSharingUnavailableError);
		expect(assignmentWebExportUrl("2026/event?")).toBe("https://scouting.davinci4744.com/admin/2026%2Fevent%3F/assignments");
	});

	test("new runtimes use PDF MIME/UTI and respect native availability", async () => {
		let shared: unknown;
		const services = {
			platform: "android", hasExpoSharing: () => true, writeFile: () => "file:///cache/schedule.pdf",
			shareIosFile: async () => "cancelled" as const,
			loadExpoSharing: async () => ({isAvailableAsync: async () => true, shareAsync: async (uri: string, options: unknown) => { shared = {uri, options}; }}),
		};
		expect(await shareNativeAssignmentFile(services, "schedule.pdf", "PDF", "application/pdf")).toBe("shared");
		expect(shared).toEqual({uri: "file:///cache/schedule.pdf", options: {mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Share scouting assignments"}});
	});
});
