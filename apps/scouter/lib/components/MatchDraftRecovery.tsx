import {useCallback, useState} from "react";
import {useFocusEffect, useRouter} from "expo-router";
import {Alert, Platform} from "react-native";
import {BeautifulButton, CardSurface, Subtitle, Title, showSnackbar} from "@ninjas-strategy/ui";
import type {MatchDraft} from "@/lib/matchDraft";
import {matchDraftStorage} from "@/lib/firebase/matchDraftStorage";
import gameStore from "@/lib/stores/gameStore";
import userStore from "@/lib/stores/userStore";
import {observer} from "mobx-react-lite";

export const MatchDraftRecovery = observer(function MatchDraftRecovery({eventId}: {eventId: string}) {
	const user = userStore.user;
	const router = useRouter();
	const [draft, setDraft] = useState<MatchDraft | null>(null);
	const [error, setError] = useState("");
	useFocusEffect(useCallback(() => {
		let alive = true;
		setDraft(null);
		setError("");
		if (user && !user.isAnonymous) {
			void matchDraftStorage.load(user.uid, eventId).then(saved => {
				if (alive) setDraft(saved);
			}).catch(() => {
				if (alive) setError("Could not read the saved match draft. Do not clear app storage.");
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
				await matchDraftStorage.remove(draft);
				setDraft(null);
			} catch {
				showSnackbar('Could not discard this draft.');
			}
		};
		if (Platform.OS === 'web') {
			if (globalThis.confirm('Discard this unfinished match?')) void remove();
		} else {
			Alert.alert('Discard unfinished match?', 'This removes your saved draft.', [
				{text: 'Keep draft', style: 'cancel'},
				{text: 'Discard', style: 'destructive', onPress: () => {
					void remove(); 
				}},
			]);
		}
	};
	return <CardSurface style={{margin: 16, padding: 16, gap: 8}}>
		<Title>Unfinished match</Title>
		<Subtitle>Team {draft.teamNumber} · {draft.matchType === 'practice' ? 'Practice' : 'Qualification'} {draft.gameNumber}</Subtitle>
		<Subtitle>Your recorded observations were saved on this device.</Subtitle>
		<BeautifulButton label="Resume match" icon="play-arrow" disabled={gameStore.isOpening} onPress={async () => {
			if (await gameStore.startGame(eventId, draft.teamNumber, draft.gameNumber, draft.year, draft.matchType)) router.push(`/scouter/${eventId}/game/0`);
		}} />
		<BeautifulButton label="Discard draft" icon="delete-outline" onPress={discard} />
	</CardSurface>;
});
