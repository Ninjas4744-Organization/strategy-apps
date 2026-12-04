import {useCallback, useState} from "react";
import {useFocusEffect, useRouter} from "expo-router";
import {Alert, Platform} from "react-native";
import {BeautifulButton, CardSurface, Subtitle, Title, showSnackbar} from "@ninjas-strategy/ui";
import type {PitDraft} from "@/lib/matchDraft";
import {pitDraftStorage} from "@/lib/firebase/matchDraftStorage";
import pitStore from "@/lib/stores/pitStore";
import userStore from "@/lib/stores/userStore";
import {observer} from "mobx-react-lite";

export const PitDraftRecovery = observer(function PitDraftRecovery({eventId}: {eventId: string}) {
	const user = userStore.user;
	const router = useRouter();
	const [draft, setDraft] = useState<PitDraft | null>(null);
	const [error, setError] = useState("");
	useFocusEffect(useCallback(() => {
		let alive = true;
		setDraft(null);
		setError("");
		if (user && !user.isAnonymous) {
			void pitDraftStorage.load(user.uid, eventId).then(saved => {
				if (alive) setDraft(saved);
			}).catch(() => {
				if (alive) setError("Could not read the saved pit draft. Do not clear app storage.");
			});
		}
		return () => {
			alive = false;
		};
	}, [eventId, user]));

	if (error) return <CardSurface style={{margin: 16, padding: 16}}><Subtitle>{error}</Subtitle></CardSurface>;
	if (!draft || draft.ownerId !== user?.uid || draft.eventId !== eventId) return null;
	const discard = () => {
		const remove = async () => {
			try {
				await pitDraftStorage.remove(draft);
				setDraft(null);
			} catch {
				showSnackbar('Could not discard this draft.');
			}
		};
		if (Platform.OS === 'web') {
			if (globalThis.confirm('Discard this unfinished pit report?')) void remove();
		} else {
			Alert.alert('Discard unfinished pit report?', 'This removes your saved draft.', [
				{text: 'Keep draft', style: 'cancel'},
				{text: 'Discard', style: 'destructive', onPress: () => {
					void remove();
				}},
			]);
		}
	};
	return <CardSurface style={{margin: 16, padding: 16, gap: 8}}>
		<Title>Unfinished pit report</Title>
		<Subtitle>Team {draft.teamNumber} · Pit scouting</Subtitle>
		<Subtitle>Your recorded observations were saved on this device.</Subtitle>
		<BeautifulButton label="Resume pit report" icon="play-arrow" disabled={pitStore.isOpening} onPress={async () => {
			if (await pitStore.startPit(draft.year, eventId, draft.teamNumber)) router.push(`/scouter/${eventId}/pit/${draft.teamNumber}`);
		}} />
		<BeautifulButton label="Discard pit draft" icon="delete-outline" onPress={discard} />
	</CardSurface>;
});
