import {useCallback, useContext, useState} from "react";
import {type Href, useFocusEffect, useRouter} from "expo-router";
import {ScrollView} from "react-native";
import {Host, Switch} from "@expo/ui";
import {observer} from "mobx-react-lite";
import styled from "styled-components/native";
import {BeautifulButton, CardSurface, Subtitle, Title} from "@ninjas-strategy/ui";
import {EventContext, type EventStore} from "@/lib/stores/eventStore";
import eventActiveUsersStore from "@/lib/stores/eventActiveUsersStore";
import teamUsersStore, {type TeamUser} from "@/lib/stores/teamUsersStore";
import eventsStore from "@/lib/stores/eventsStore";
import userStore from "@/lib/stores/userStore";
import {DEMO_TEAM} from "@/lib/demo/data";

export default observer(function ActiveScoutersPage() {
	const {eventId} = useContext(EventContext) as EventStore;
	const router = useRouter();
	const [pending, setPending] = useState<string[]>([]);
	const [saveError, setSaveError] = useState<string | null>(null);
	const subscribe = useCallback(() => {
		teamUsersStore.subscribeForCurrentTeam();
		eventActiveUsersStore.subscribeForEvent(eventId);
	}, [eventId]);
	useFocusEffect(useCallback(() => {
		subscribe();
		return () => {
			teamUsersStore.unsubscribe();
			eventActiveUsersStore.unsubscribe();
		};
	}, [subscribe]));
	const loading = teamUsersStore.isLoading || eventActiveUsersStore.isLoading;
	const loadError = teamUsersStore.error || eventActiveUsersStore.error;
	const scouters = teamUsersStore.scouters;
	const availableCount = scouters.filter(scouter => eventActiveUsersStore.activeUsers[scouter.id]?.active === true).length;
	const toggleAvailability = async (scouter: TeamUser, available: boolean) => {
		if (pending.includes(scouter.id)) return;
		setSaveError(null);
		setPending(current => [...current, scouter.id]);
		try {
			if (!await eventActiveUsersStore.setUserActive(eventId, scouter, available)) {
				setSaveError(`Could not save availability for ${scouter.name}. Please try again.`);
			}
		} finally {
			setPending(current => current.filter(id => id !== scouter.id));
		}
	};
	return <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{padding: 16, gap: 16}}>
		<Card>
			<Title>{eventsStore.events[eventId]?.name ?? eventId}</Title>
			<Subtitle>Team {userStore.isDemo ? DEMO_TEAM : userStore.userData?.team} · availability for this event</Subtitle>
			<Subtitle>Mark who is available to scout. Only available scouters can join the random draw and submit reports for this event.</Subtitle>
			<Subtitle>Existing assignments are kept when someone becomes unavailable. Review their assignments before the next match.</Subtitle>
		</Card>
		{loading ? <Card><Title>Loading scouters…</Title></Card> : loadError ? <Card>
			<Title>Could not load availability</Title>
			<ErrorText selectable accessibilityRole="alert">{loadError}</ErrorText>
			<BeautifulButton icon="refresh" label="Retry" onPress={subscribe} />
		</Card> : scouters.length === 0 ? <Card>
			<Title>No scouters in your team yet</Title>
			<Subtitle>Team members need to register with your team member code first.</Subtitle>
		</Card> : <Card>
			<Title>{availableCount} of {scouters.length} available</Title>
			{scouters.map(scouter => {
				const active = eventActiveUsersStore.activeUsers[scouter.id]?.active === true;
				const saving = pending.includes(scouter.id);
				return <ScouterRow key={scouter.id}>
					<Host matchContents={{vertical: true}} style={{width: "100%"}}>
						<Switch label={scouter.name} value={active} disabled={saving}
							onValueChange={value => void toggleAvailability(scouter, value)} />
					</Host>
					<Subtitle>{saving ? "Saving…" : active ? "Available" : "Unavailable"}</Subtitle>
				</ScouterRow>;
			})}
		</Card>}
		{saveError && <ErrorText selectable accessibilityRole="alert">{saveError}</ErrorText>}
		<BeautifulButton icon="shuffle" label="Scouting assignments" disabled={loading || !!loadError || pending.length > 0}
			onPress={() => router.push(`/admin/${eventId}/assignments` as Href)} />
	</ScrollView>;
});

const Card = styled(CardSurface)`
	padding: 16px;
	gap: 12px;
`;
const ScouterRow = styled.View`
	padding: 12px 0;
	gap: 6px;
	border-bottom-width: 1px;
	border-bottom-color: ${({theme}) => theme.border};
`;
const ErrorText = styled(Subtitle)`
	color: ${({theme}) => theme.danger};
`;
