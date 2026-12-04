import {observer} from "mobx-react-lite";
import {ScrollView} from "react-native";
import {useState} from "react";
import {BeautifulButton, CardSurface, Subtitle, Title, showSnackbar} from "@ninjas-strategy/ui";
import * as Clipboard from "expo-clipboard";
import styled from "styled-components/native";
import {OfflineQueue} from "@/lib/OfflineQueue";
import userStore from "@/lib/stores/userStore";

const Panel = styled(CardSurface)`
	margin: 8px 16px;
	padding: 12px;
	gap: 6px;
`;

export const PendingReports = observer(function PendingReports() {
	const [expanded, setExpanded] = useState(false);
	const reports = OfflineQueue.reports.filter(report => report.scouter_id === userStore.user?.uid);
	const otherCount = OfflineQueue.reports.length - reports.length;
	if (userStore.isDemo) return null;
	if (!reports.length && !otherCount && !OfflineQueue.storageError) return null;
	const failed = reports.filter(report => report.queue_error);
	return <Panel>
		{!!OfflineQueue.storageError && <Subtitle>{OfflineQueue.storageError}</Subtitle>}
		{!!reports.length && <>
			<Title>{reports.length} saved {reports.length === 1 ? 'report' : 'reports'} waiting for upload</Title>
			<Subtitle>{OfflineQueue.isSyncing ? 'Checking for uploads…' : 'Saved on this device. Reports upload automatically when connected.'}</Subtitle>
			{!!failed.length && <Subtitle>{failed.length} could not upload. Review the details before the event ends.</Subtitle>}
			<BeautifulButton label={expanded ? "Hide report details" : "View saved reports"} icon="assignment" onPress={() => setExpanded(!expanded)} />
			{expanded && <>
				<ScrollView style={{maxHeight: 200}}>{reports.map(report => <Subtitle key={report.queue_id}>
					{report.eventId} · Team {report.team_number} · {report.type === 'pit' ? 'Pit' : `${report.match_type ?? 'qualification'} ${report.game_number}`}
					{report.queue_error ? ` — ${report.queue_error}` : ' — Waiting for upload'}
				</Subtitle>)}</ScrollView>
				<BeautifulButton label="Copy reports for recovery" icon="content-copy" onPress={async () => {
					try {
						await Clipboard.setStringAsync(JSON.stringify(reports, null, 2));
						showSnackbar('Saved reports copied.');
					} catch {
						showSnackbar('Could not copy saved reports.');
					}
				}} />
			</>}
		</>}
		{!!otherCount && <Subtitle>{otherCount} saved reports belong to another or unknown account. Sign in as the original scouter to upload them.</Subtitle>}
		<BeautifulButton label={OfflineQueue.isSyncing ? "Checking…" : "Retry uploads"} icon="cloud-upload" disabled={OfflineQueue.isSyncing} onPress={OfflineQueue.resendUnsentGameData} />
	</Panel>;
});
