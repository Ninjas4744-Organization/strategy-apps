import {useState} from "react";
import {Checkbox, Host} from "@expo/ui";
import styled from "styled-components/native";
import {BeautifulButton, CardSurface, NativeSelect, Row, SimpleButton, Subtitle, Title, showSnackbar} from "@ninjas-strategy/ui";
import {assignmentExportFilename, buildAssignmentExport, canDrawMatch, drawAssignments, type AssignmentDraw, type AssignmentExportFormat, type DrawMatch, type DrawScouter, type ScoutingSlot} from "@/lib/assignment-draw";
import {shareAssignmentFile} from "@/lib/share-assignment-file";
import {Linking} from "react-native";
import {AssignmentSharingUnavailableError, assignmentWebExportUrl} from "@/lib/native-assignment-sharing";

type Props = {
	eventId: string;
	eventName: string;
	matches: DrawMatch[];
	scouters: DrawScouter[];
	assignments: ScoutingSlot[];
	loading: boolean;
	saving: boolean;
	onSave: (slots: ScoutingSlot[], matches: DrawMatch[]) => Promise<{savedCount: number; error?: string}>;
};

export function AssignmentDrawCard({eventId, eventName, matches, scouters, assignments, loading, saving, onSave}: Props) {
	const [excluded, setExcluded] = useState<string[]>([]);
	const [from, setFrom] = useState("");
	const [to, setTo] = useState("");
	const [format, setFormat] = useState<AssignmentExportFormat>("pdf");
	const [preview, setPreview] = useState<{signature: string; draw: AssignmentDraw} | null>(null);
	const [saveError, setSaveError] = useState<string | null>(null);
	const [exportError, setExportError] = useState<string | null>(null);
	const [needsWebExport, setNeedsWebExport] = useState(false);
	const [exporting, setExporting] = useState(false);
	const upcoming = matches.filter(canDrawMatch);
	const first = from || upcoming[0]?.matchNumber || "";
	const last = to || upcoming[upcoming.length - 1]?.matchNumber || "";
	const rangeValid = !!first && !!last && Number(first) <= Number(last);
	const selectedMatches = upcoming.filter(match => Number(match.matchNumber) >= Number(first) && Number(match.matchNumber) <= Number(last));
	const selectedScouters = scouters.filter(scouter => !excluded.includes(scouter.id));
	// A preview is usable only while all the data it was generated from still matches.
	const signature = JSON.stringify({eventId, selectedMatches, selectedScouters, assignments});
	const draw = preview?.signature === signature ? preview.draw : null;
	const stale = !!preview && !draw;
	const blocked = loading || saving || exporting;
	const canGenerate = !blocked && rangeValid && selectedMatches.length > 0 && selectedScouters.length > 0;
	const matchOptions = upcoming.map(match => ({label: `Match ${match.matchNumber}`, value: match.matchNumber}));

	const generate = () => {
		setSaveError(null);
		setPreview({signature, draw: drawAssignments(selectedMatches, selectedScouters, assignments)});
	};
	const save = async () => {
		if (!draw || blocked) return;
		setSaveError(null);
		try {
			const result = await onSave(draw.assignments, draw.matches);
			setSaveError(result.error ?? null);
			if (!result.error || result.savedCount > 0) setPreview(null);
		} catch {
			setSaveError("Saving failed. Your preview is still available. Check your connection and try again.");
		}
	};
	const exportFile = async () => {
		if (blocked || !assignments.length) return;
		setExportError(null);
		setNeedsWebExport(false);
		setExporting(true);
		try {
			let contents: string | Uint8Array;
			if (format === "pdf") {
				const [{buildAssignmentPdf}, {loadAssignmentPdfFont}] = await Promise.all([import("@/lib/assignment-pdf"), import("@/lib/assignment-pdf-font")]);
				contents = await buildAssignmentPdf(eventName, assignments, matches, await loadAssignmentPdfFont());
			} else {
				contents = buildAssignmentExport(eventName, assignments, matches, format);
			}
			const result = await shareAssignmentFile(assignmentExportFilename(eventId, format), contents, format === "pdf" ? "application/pdf" : format === "csv" ? "text/csv" : "text/plain");
			if (result === "downloaded") showSnackbar("File downloaded. Attach it in WhatsApp to share.");
		} catch (error) {
			console.error("[Assignment export] Failed to create or share file", error);
			setNeedsWebExport(error instanceof AssignmentSharingUnavailableError);
			setExportError(error instanceof AssignmentSharingUnavailableError ? error.message : "Could not export the file. Try again.");
		} finally {
			setExporting(false);
		}
	};

	return <>
		<Card>
			<Title>Random assignment draw</Title>
			<Subtitle>Fill unassigned robots with a balanced random draw. Existing assignments stay in place; playing and finished matches are skipped.</Subtitle>
			{loading ? <Subtitle>Loading assignments and participants…</Subtitle> : <>
				<Title>Participants · {selectedScouters.length} selected</Title>
				{scouters.length === 0 ? <Subtitle>Mark scouters as available in Active scouters to include them in the draw.</Subtitle> : <Participants>
					{scouters.map(scouter => <Host key={scouter.id} matchContents>
						<Checkbox label={scouter.name} value={!excluded.includes(scouter.id)} disabled={blocked}
							onValueChange={checked => setExcluded(current => checked ? current.filter(id => id !== scouter.id) : [...current, scouter.id])} />
					</Host>)}
				</Participants>}
				{upcoming.length === 0 ? <Subtitle>No upcoming qualification matches are available for a draw.</Subtitle> : <>
					<RangeRow>
						<RangeField><NativeSelect label="From match" value={first} options={matchOptions} disabled={blocked} onSelect={setFrom} /></RangeField>
						<RangeField><NativeSelect label="Through match" value={last} options={matchOptions} disabled={blocked} onSelect={setTo} /></RangeField>
					</RangeRow>
					{!rangeValid && <ErrorText>The last match must be at or after the first match.</ErrorText>}
					<BeautifulButton icon="shuffle" label={draw ? "Shuffle again" : "Generate preview"} disabled={!canGenerate} onPress={generate} />
				</>}
			</>}
			{stale && <Subtitle>The selection, schedule or assignments changed. Generate a fresh preview.</Subtitle>}
			{saving && <Subtitle accessibilityRole="alert">Saving assignments…</Subtitle>}
			{draw && <Preview>
				<Title>Preview · {draw.assignments.length} new assignments</Title>
				<Subtitle>{draw.matches.length} matches · one robot per scouter in each match</Subtitle>
				{draw.unfilledSlots > 0 && <ErrorText>{draw.unfilledSlots} robots will remain unassigned. Select more active scouters for full coverage.</ErrorText>}
				{draw.workloads.map(load => <Subtitle key={load.scouter.id}>{load.scouter.name}: +{load.added} · {load.total} total in event</Subtitle>)}
				<PreviewScroll nestedScrollEnabled>
					{draw.matches.map(match => {
						const slots = draw.assignments.filter(slot => slot.matchNumber === match.matchNumber);
						return slots.length ? <PreviewMatch key={match.id}>
							<Title>Match {match.matchNumber}</Title>
							{slots.map(slot => <Subtitle key={slot.teamNumber}>{slot.teamNumber} → {slot.scouterName}</Subtitle>)}
						</PreviewMatch> : null;
					})}
				</PreviewScroll>
				{draw.assignments.length === 0 && <Subtitle>No new assignments are needed for this selection.</Subtitle>}
				<BeautifulButton icon="save" label={saving ? "Saving…" : `Save ${draw.assignments.length} assignments`} disabled={blocked || !draw.assignments.length} onPress={save} />
				<SimpleButton accessibilityRole="button" disabled={blocked} onPress={() => setPreview(null)}><Subtitle>Discard preview</Subtitle></SimpleButton>
			</Preview>}
			{saveError && <ErrorText selectable accessibilityRole="alert">{saveError}</ErrorText>}
		</Card>
		<Card>
			<Title>Export / share</Title>
			<Subtitle>Export all {assignments.length} saved assignments in this event. PDF includes clear tables by match and by scouter, with Hebrew names supported. Share the file to WhatsApp or download it from your browser.</Subtitle>
			{draw && <Subtitle>Save your preview first to include it in the export.</Subtitle>}
			<NativeSelect label="File format" value={format} disabled={blocked} options={[{label: "PDF (.pdf) — tables for WhatsApp", value: "pdf"}, {label: "Text (.txt) — easy to read", value: "txt"}, {label: "CSV (.csv) — Excel / Sheets", value: "csv"}]} onSelect={value => setFormat(value as AssignmentExportFormat)} />
			<BeautifulButton icon="share" label={exporting ? "Exporting…" : "Export / share file"} disabled={blocked || !assignments.length} onPress={exportFile} />
			{exportError && <ErrorText selectable accessibilityRole="alert">{exportError}</ErrorText>}
			{needsWebExport && <BeautifulButton icon="open-in-browser" label="Export from website" onPress={() => {
				void Linking.openURL(assignmentWebExportUrl(eventId)).catch(() => setExportError("Could not open the website. Open scouting.davinci4744.com in your browser."));
			}} />}
		</Card>
	</>;
}

const Card = styled(CardSurface)`
	margin: 8px 16px;
	padding: 14px;
	gap: 12px;
`;
const Participants = styled.View`
	gap: 10px;
`;
const RangeRow = styled(Row)`
	flex-wrap: wrap;
	gap: 12px;
`;
const RangeField = styled.View`
	flex: 1;
	min-width: 130px;
`;
const Preview = styled.View`
	gap: 8px;
	padding-top: 12px;
	border-top-width: 1px;
	border-top-color: ${({theme}) => theme.border};
`;
const PreviewScroll = styled.ScrollView`
	max-height: 280px;
`;
const PreviewMatch = styled.View`
	gap: 4px;
	padding: 8px 0;
`;
const ErrorText = styled(Subtitle)`
	color: ${({theme}) => theme.danger};
`;
