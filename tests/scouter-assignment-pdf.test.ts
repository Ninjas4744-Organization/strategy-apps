import {describe, expect, test} from "bun:test";
import {readFileSync} from "node:fs";
import {PDFDocument} from "pdf-lib";
import {buildAssignmentPdf, pdfVisualText} from "../apps/scouter/lib/assignment-pdf";
import type {DrawMatch} from "../apps/scouter/lib/assignment-draw";

const font = new Uint8Array(readFileSync(new URL("../apps/scouter/assets/fonts/NotoSansHebrew-Regular.ttf", import.meta.url)));
const date = new Date("2026-12-07T07:00:00Z");
const match = (number: number): DrawMatch => ({id: `q${number}`, matchNumber: String(number), matchType: "qualification", status: "queued", redTeams: ["4744", "1690", "2910"], blueTeams: ["254", "4414", "2481"]});

describe("assignment PDF", () => {
	test("creates a real PDF with embedded fonts, event metadata and both schedule sections", async () => {
		const assignments = [{matchNumber: "2", teamNumber: "4744", scouterId: "a", scouterName: "יובל כהן"}, {matchNumber: "2", teamNumber: "1690", scouterId: "b", scouterName: "Alex (4744) לוי"}];
		const bytes = await buildAssignmentPdf("תחרות הדגמה", assignments, [match(2)], font, date);
		expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
		const pdf = await PDFDocument.load(bytes);
		expect(pdf.getTitle()).toBe("Scouting assignments - תחרות הדגמה");
		expect(pdf.getCreationDate()).toEqual(date);
		expect(pdf.getPageCount()).toBe(2);
		for (const page of pdf.getPages()) {
			expect(page.getWidth()).toBeCloseTo(595.28, 1);
			expect(page.getHeight()).toBeCloseTo(841.89, 1);
			expect(page.node.Resources()?.toString()).toContain("Font");
		}
		expect(bytes.length).toBeLessThan(100_000);
	});

	test("handles long names, missing schedule metadata, control characters and multi-page competitions", async () => {
		const matches = Array.from({length: 30}, (_, i) => match(i + 1));
		const assignments = matches.flatMap(item => [...item.redTeams, ...item.blueTeams].map((team, i) => ({
			matchNumber: item.matchNumber, teamNumber: team, scouterId: String(i),
			scouterName: i === 0 ? "Long unbroken name ".repeat(30) : `סקאוטר ${i}\nName`,
		})));
		const snapshot = JSON.stringify(assignments);
		const bytes = await buildAssignmentPdf("Long event title ".repeat(12), assignments, [], font, date);
		const pdf = await PDFDocument.load(bytes);
		expect(pdf.getPageCount()).toBeGreaterThan(2);
		expect(pdf.getPageCount()).toBeLessThan(100);
		expect(bytes.length).toBeLessThan(500_000);
		expect(JSON.stringify(assignments)).toBe(snapshot);
	});

	test("preserves numeric order in Hebrew names and handles an empty schedule", async () => {
		expect(pdfVisualText("נועם לוי 17")).toBe("17 יול םעונ");
		expect(pdfVisualText("Dana 4744")).toBe("Dana 4744");
		const pdf = await PDFDocument.load(await buildAssignmentPdf("Empty event", [], [], font, date));
		expect(pdf.getPageCount()).toBe(1);
	});
});
