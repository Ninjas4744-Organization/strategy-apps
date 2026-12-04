import styled from "styled-components/native";
import {observer} from "mobx-react-lite";
import {PageTitle} from "@/lib/components/game/PageTitle";
import userStore from "@/lib/stores/userStore";
import gameStore from "@/lib/stores/gameStore";
import {BodyScroll, BeautifulButton, BottomSafeArea, GameForm, Title} from "@ninjas-strategy/ui";
import {useLocalSearchParams, useRouter} from "expo-router";
import {KeyboardAvoidingView, Platform} from "react-native";
import {games} from "@ninjas-strategy/frc-games";
import eventsStore from "@/lib/stores/eventsStore";
import {KeyboardAwareScrollView} from "react-native-keyboard-controller";
import {usePreventDraftLoss} from "@/lib/hooks/preventDraftLoss";

const Container = styled.View`
	background-color: transparent;
	display: flex;
	flex-direction: column;
	flex: 1;
	padding: 8px;
`;

export default observer(function TeleopPage() {
	const router = useRouter();
	const {eventId: eventIdParam, pageNum: pageNumParam} = useLocalSearchParams();
	const eventId = Array.isArray(eventIdParam) ? eventIdParam[0] : eventIdParam;
	const pageNum = Array.isArray(pageNumParam) ? pageNumParam[0] : pageNumParam;
	const {data, updateValue, matchType, isSubmitting, hasDraft} = gameStore;
	const {events} = eventsStore;

	usePreventDraftLoss(pageNum === "0" && (hasDraft || isSubmitting), () => gameStore.hasDraft, () => gameStore.reset(), () => gameStore.isSubmitting, userStore.user?.isAnonymous ? undefined : () => gameStore.persistDraft());

	const event = eventId ? events[eventId] : undefined;

	if (!event || !pageNum || !hasDraft || gameStore.draftEventId !== eventId || gameStore.draftOwnerId !== userStore.user?.uid) {
		return <Container><Title>Match form unavailable. Go back and start a new match.</Title></Container>;
	}

	const game = games[event.year];
	if (!game) {
		return <Container><Title>Match form unavailable. Go back and start a new match.</Title></Container>;
	}

	const page = game.pages[parseInt(pageNum as string)];
	if (!page || page.sections(data).some(section => !game.sections[section])) {
		return <Container><Title>Match form unavailable. Go back and start a new match.</Title></Container>;
	}

	const isLastPage = parseInt(pageNum as string) === game.pages.length - 1;

	return <KeyboardAvoidingView
		behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
		style={{ flexGrow: 1, flex: 1 }}>
		<Container>
			<PageTitle
				compact
				title={matchType === "practice" ? `Practice ${page.title}` : page.title}
				subtitle={page.description}
				icon={page.icon}/>
			<KeyboardAwareScrollView ScrollViewComponent={BodyScroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" bottomOffset={16}>
				<GameForm
					{...game}
					pageNum={parseInt(pageNum as string)}
					data={data}
					setData={(key, value) => updateValue(key, value)} />
				{isLastPage && (
					<BottomSafeArea>
						<BeautifulButton
							label={isSubmitting ? "Saving report…" : matchType === "practice" ? "Submit Practice Report" : "Submit Match Report"}
							disabled={isSubmitting}
							icon="cloud-upload"
							onPress={() => gameStore.submitToFirebase(eventId).then(sent => sent && router.dismissTo(`/scouter/${eventId}`))} />
					</BottomSafeArea>
				)}
			</KeyboardAwareScrollView>
		</Container>
	</KeyboardAvoidingView>;
});
