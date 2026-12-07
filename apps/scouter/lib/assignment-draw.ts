export type ScoutingSlot = {
	matchNumber: string;
	teamNumber: string;
	scouterId: string;
	scouterName: string;
};

export type DrawMatch = {
	id: string;
	matchNumber: string;
	matchType: "qualification" | "practice";
	status: string;
	redTeams: string[];
	blueTeams: string[];
};

export type DrawScouter = {id: string; name: string};
export type AssignmentDraw = {
	assignments: ScoutingSlot[];
	matches: DrawMatch[];
	unfilledSlots: number;
	workloads: {scouter: DrawScouter; added: number; total: number}[];
};

export const canDrawMatch = (match: DrawMatch) => match.matchType === "qualification"
	&& match.status !== "finished" && match.status !== "playing";

const shuffled = <T>(items: T[], random: () => number): T[] => {
	const result = [...items];
	for (let i = result.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[result[i], result[j]] = [result[j], result[i]];
	}
	return result;
};

// Fill open robots only. Existing assignments also count toward each person's workload.
export function drawAssignments(
	matches: DrawMatch[], scouters: DrawScouter[], existing: ScoutingSlot[], random = Math.random,
): AssignmentDraw {
	const participants = [...new Map(scouters.map(scouter => [scouter.id, scouter])).values()];
	const workloads = participants.map(scouter => ({
		scouter, added: 0, total: existing.filter(slot => slot.scouterId === scouter.id).length,
	}));
	const assignments: ScoutingSlot[] = [];
	let unfilledSlots = 0;
	const eligibleMatches = matches.filter(canDrawMatch).sort((a, b) => Number(a.matchNumber) - Number(b.matchNumber));
	for (const match of eligibleMatches) {
		const fixed = existing.filter(slot => slot.matchNumber === match.matchNumber);
		const busy = new Set(fixed.map(slot => slot.scouterId));
		const occupied = new Set(fixed.map(slot => slot.teamNumber));
		// Randomizing the robots prevents short-handed crews from always missing the blue alliance.
		const robots = shuffled([...new Set([...match.redTeams, ...match.blueTeams])].filter(team => !occupied.has(team)), random);
		for (const teamNumber of robots) {
			const available = shuffled(workloads.filter(load => !busy.has(load.scouter.id)), random)
				.sort((a, b) => a.total - b.total);
			const chosen = available[0];
			if (!chosen) {
				unfilledSlots++;
				continue;
			}
			assignments.push({matchNumber: match.matchNumber, teamNumber, scouterId: chosen.scouter.id, scouterName: chosen.scouter.name});
			busy.add(chosen.scouter.id);
			chosen.added++;
			chosen.total++;
		}
	}
	return {assignments, matches: eligibleMatches, unfilledSlots, workloads};
}

export type AssignmentTextExportFormat = "txt" | "csv";
export type AssignmentExportFormat = AssignmentTextExportFormat | "pdf";

const csvCell = (value: string) => {
	// Quoting alone does not prevent spreadsheet formulas in user-supplied names.
	const safe = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
	return `"${safe.replace(/"/g, '""')}"`;
};

export function buildAssignmentExport(eventName: string, assignments: ScoutingSlot[], matches: DrawMatch[], format: AssignmentTextExportFormat) {
	const ordered = [...assignments].sort((a, b) => Number(a.matchNumber) - Number(b.matchNumber)
		|| a.teamNumber.localeCompare(b.teamNumber, undefined, {numeric: true}) || a.scouterName.localeCompare(b.scouterName));
	const stationFor = (slot: ScoutingSlot) => {
		const match = matches.find(item => item.matchType === "qualification" && item.matchNumber === slot.matchNumber);
		const red = match?.redTeams.indexOf(slot.teamNumber) ?? -1;
		const blue = match?.blueTeams.indexOf(slot.teamNumber) ?? -1;
		return red >= 0 ? `Red ${red + 1}` : blue >= 0 ? `Blue ${blue + 1}` : "";
	};
	if (format === "csv") {
		const rows = [["Event", "Match", "Station", "Robot team", "Scouter"],
			...ordered.map(slot => [eventName, slot.matchNumber, stationFor(slot), slot.teamNumber, slot.scouterName])];
		return "\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n");
	}
	const lines = [`Scouting assignments — ${eventName}`, "Qualification matches · saved assignments", ""];
	for (const number of [...new Set(ordered.map(slot => slot.matchNumber))]) {
		lines.push(`Match ${number}`);
		for (const slot of ordered.filter(item => item.matchNumber === number)) {
			lines.push(`  ${stationFor(slot) || "Robot"} · ${slot.teamNumber} — ${slot.scouterName}`);
		}
		lines.push("");
	}
	lines.push("By scouter", "");
	for (const id of [...new Set(ordered.map(slot => slot.scouterId))]) {
		const slots = ordered.filter(slot => slot.scouterId === id);
		lines.push(slots[0].scouterName);
		for (const slot of slots) lines.push(`  Match ${slot.matchNumber} · ${slot.teamNumber}${stationFor(slot) ? ` · ${stationFor(slot)}` : ""}`);
		lines.push("");
	}
	return lines.join("\r\n");
}

export const assignmentExportFilename = (eventId: string, format: AssignmentExportFormat) =>
	`scouting-${eventId.replace(/[^a-zA-Z0-9_-]/g, "_")}.${format}`;

export const assignmentIdFor = (matchNumber: string, teamNumber: string) =>
	`match-${matchNumber.trim()}-team-${teamNumber.trim()}`.replace(/[^A-Za-z0-9_-]/g, "_");
