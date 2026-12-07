import type {PDFFont, PDFPage} from "pdf-lib";
import bidiFactory from "bidi-js";
import type {DrawMatch, ScoutingSlot} from "./assignment-draw";

// The self-contained build avoids Metro's default-import interop issue in standard-fonts/tslib.
const {PDFDocument, PageSizes, rgb} = require("pdf-lib/dist/pdf-lib") as typeof import("pdf-lib");
const fontkit = require("@pdf-lib/fontkit/dist/fontkit.umd") as typeof import("@pdf-lib/fontkit");
const bidi = bidiFactory();
const ink = rgb(0.08, 0.12, 0.2);
const muted = rgb(0.35, 0.4, 0.46);
const blue = rgb(0.12, 0.29, 0.65);
const rule = rgb(0.84, 0.87, 0.91);
const margin = 32;
const bottom = 48;
const lineHeight = 15;

// Resolve mixed Hebrew/Latin text once. The embedded font is then laid out left to right.
export const pdfVisualText = (text: string) => bidi.getReorderedString(text, bidi.getEmbeddingLevels(text));

function cleanText(text: string, supported: Set<number>) {
	return [...text].map(char => {
		const code = char.codePointAt(0)!;
		return code < 32 || code === 127 ? " " : supported.has(code) ? char : "?";
	}).join("");
}

function wrapText(text: string, font: PDFFont, size: number, width: number): string[] {
	const lines: string[] = [];
	let current = "";
	for (const word of text.trim().split(/\s+/)) {
		if (font.widthOfTextAtSize(pdfVisualText(current ? `${current} ${word}` : word), size) <= width) {
			current = current ? `${current} ${word}` : word;
			continue;
		}
		if (current) lines.push(current);
		current = "";
		for (const char of word) {
			if (current && font.widthOfTextAtSize(pdfVisualText(current + char), size) > width) {
				lines.push(current);
				current = "";
			}
			current += char;
		}
	}
	if (current || !lines.length) lines.push(current);
	return lines;
}

export async function buildAssignmentPdf(
	eventName: string, assignments: ScoutingSlot[], matches: DrawMatch[], fontBytes: Uint8Array, generatedAt = new Date(),
): Promise<Uint8Array> {
	const document = await PDFDocument.create();
	document.setTitle(`Scouting assignments - ${eventName}`);
	document.setAuthor("The Ninja Scouter");
	document.setCreationDate(generatedAt);
	document.setModificationDate(generatedAt);
	document.registerFontkit({create(bytes: Uint8Array) {
		const face = fontkit.create(bytes);
		// fontkit's public typings omit its supported direction argument.
		const layout = face.layout.bind(face) as (text: string, features: Parameters<typeof face.layout>[1], script?: string, language?: string, direction?: string) => ReturnType<typeof face.layout>;
		face.layout = (text, features) => layout(text, features, undefined, undefined, "ltr");
		return face;
	}});
	const font = await document.embedFont(fontBytes, {subset: true});
	const supported = new Set(font.getCharacterSet());
	const safe = (text: string) => cleanText(text, supported);
	const width = PageSizes.A4[0] - margin * 2;
	const eventLines = wrapText(safe(eventName), font, 12, width).slice(0, 4);
	const byNumber = (a: ScoutingSlot, b: ScoutingSlot) => Number(a.matchNumber) - Number(b.matchNumber);
	const station = (slot: ScoutingSlot) => {
		const match = matches.find(item => item.matchType === "qualification" && item.matchNumber === slot.matchNumber);
		const red = match?.redTeams.indexOf(slot.teamNumber) ?? -1;
		const blueIndex = match?.blueTeams.indexOf(slot.teamNumber) ?? -1;
		return red >= 0 ? `Red ${red + 1}` : blueIndex >= 0 ? `Blue ${blueIndex + 1}` : "-";
	};
	const stationOrder = (slot: ScoutingSlot) => {
		const label = station(slot);
		return label.startsWith("Red") ? Number(label.slice(-1)) : label.startsWith("Blue") ? 3 + Number(label.slice(-1)) : 7;
	};
	const ordered = [...assignments].sort((a, b) => byNumber(a, b) || stationOrder(a) - stationOrder(b) || a.teamNumber.localeCompare(b.teamNumber, undefined, {numeric: true}));
	let page: PDFPage;
	let cursor = 0;
	const text = (value: string, x: number, y: number, size: number, color = ink, availableWidth?: number) => {
		const clean = safe(value);
		const visual = pdfVisualText(clean);
		const rtl = bidi.getEmbeddingLevels(clean).paragraphs[0]?.level === 1;
		page.drawText(visual, {x: rtl && availableWidth ? x + availableWidth - font.widthOfTextAtSize(visual, size) : x, y, font, size, color});
	};
	const newPage = (section: string, headers: string[], columns: number[]) => {
		page = document.addPage(PageSizes.A4);
		cursor = page.getHeight() - margin;
		text("THE NINJA SCOUTER", margin, cursor - 8, 8.5, blue);
		text("Scouting assignments", margin, cursor - 37, 22);
		cursor -= 59;
		for (const line of eventLines) {
			text(line, margin, cursor, 12, muted, width);
			cursor -= 17;
		}
		text(`${assignments.length} assignments  /  ${new Set(assignments.map(slot => slot.matchNumber)).size} matches  /  ${new Set(assignments.map(slot => slot.scouterId)).size} scouters`, margin, cursor - 3, 9, muted);
		cursor -= 31;
		text(section, margin, cursor, 14, blue);
		cursor -= 15;
		page.drawRectangle({x: margin, y: cursor - 28, width, height: 28, color: ink});
		let x = margin;
		headers.forEach((header, index) => {
			text(header, x + 10, cursor - 18, 10, rgb(1, 1, 1));
			x += columns[index];
		});
		cursor -= 28;
	};
	const table = (section: string, headers: string[], columns: number[], rows: {cells: string[]; group: string}[]) => {
		newPage(section, headers, columns);
		const bodyHeight = cursor - bottom;
		let previousGroup = "";
		let alternate = false;
		for (const row of rows) {
			if (previousGroup !== row.group) alternate = !alternate;
			previousGroup = row.group;
			const cellLines = row.cells.map((cell, index) => wrapText(safe(cell), font, 11, columns[index] - 20));
			const count = Math.max(...cellLines.map(lines => lines.length));
			const rowHeight = Math.max(32, count * lineHeight + 16);
			// Keep normal rows intact; only a row taller than a whole page can continue.
			if (rowHeight <= bodyHeight && cursor - rowHeight < bottom) newPage(section, headers, columns);
			let offset = 0;
			while (offset < count) {
				const room = Math.floor((cursor - bottom - 16) / lineHeight);
				if (room < 1) {
					newPage(section, headers, columns);
					continue;
				}
				const take = Math.min(room, count - offset);
				const height = Math.max(32, take * lineHeight + 16);
				page.drawRectangle({x: margin, y: cursor - height, width, height, color: alternate ? rgb(0.95, 0.97, 0.99) : rgb(1, 1, 1)});
				let x = margin;
				cellLines.forEach((lines, index) => {
					const fragment = lines.slice(offset, offset + take);
					if (!fragment.length && offset > 0) fragment.push(lines[0]);
					fragment.forEach((line, lineIndex) => {
						const color = row.cells[index].startsWith("Red ") ? rgb(0.66, 0.16, 0.19) : row.cells[index].startsWith("Blue ") ? blue : ink;
						text(line, x + 10, cursor - 20 - lineIndex * lineHeight, 11, color, columns[index] - 20);
					});
					x += columns[index];
				});
				cursor -= height;
				page.drawLine({start: {x: margin, y: cursor}, end: {x: margin + width, y: cursor}, thickness: 0.5, color: rule});
				offset += take;
			}
		}
		if (!rows.length) text("No saved assignments.", margin + 10, cursor - 28, 11, muted);
	};
	table("By match", ["Match", "Station", "Robot team", "Scouter"], [60, 94, 104, width - 258], ordered.map(slot => ({
		cells: [slot.matchNumber, station(slot), slot.teamNumber, slot.scouterName], group: slot.matchNumber,
	})));
	const personal = [...ordered].sort((a, b) => a.scouterName.localeCompare(b.scouterName) || a.scouterId.localeCompare(b.scouterId) || byNumber(a, b));
	if (personal.length) table("By scouter - personal schedules", ["Scouter", "Match", "Station", "Robot team"], [width - 258, 60, 94, 104], personal.map(slot => ({
		cells: [slot.scouterName, slot.matchNumber, station(slot), slot.teamNumber], group: slot.scouterId,
	})));
	const pages = document.getPages();
	pages.forEach((current, index) => {
		page = current;
		page.drawLine({start: {x: margin, y: 37}, end: {x: margin + width, y: 37}, thickness: 0.5, color: rule});
		text(`Saved qualification assignments | ${generatedAt.toLocaleDateString("en-GB")}`, margin, 22, 8, muted);
		const label = `${index + 1} / ${pages.length}`;
		text(label, margin + width - font.widthOfTextAtSize(label, 9), 22, 9, muted);
	});
	return document.save();
}
