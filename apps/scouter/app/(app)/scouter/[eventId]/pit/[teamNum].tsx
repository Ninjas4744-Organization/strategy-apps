import {usePreventDraftLoss} from "@/lib/hooks/preventDraftLoss";
import {observer} from "mobx-react-lite";
import {useLocalSearchParams, useRouter} from "expo-router";
import eventsStore from "@/lib/stores/eventsStore";
import {BeautifulButton, BodyScroll, BottomSafeArea, Title} from "@ninjas-strategy/ui";
import {games} from "@ninjas-strategy/frc-games";
import {PitForm} from "@ninjas-strategy/ui/pit_form";
import userStore from "@/lib/stores/userStore";
import pitStore from "@/lib/stores/pitStore";
import {KeyboardAwareScrollView} from "react-native-keyboard-controller";

export default observer(function ScouterEvent() {
	const router = useRouter();
	const {eventId: eventIdParam, teamNum: teamNumParam} = useLocalSearchParams();
	const eventId = Array.isArray(eventIdParam) ? eventIdParam[0] : eventIdParam;
	const teamNum = Array.isArray(teamNumParam) ? teamNumParam[0] : teamNumParam;
	const event = eventId ? eventsStore.events[eventId] : undefined;
	const game = event ? games[event.year] : null;
	const {pitScoutingAttributes} = game || {};
	const {data, updateValue, isSubmitting, hasDraft} = pitStore;

	usePreventDraftLoss(hasDraft || isSubmitting, () => pitStore.hasDraft, () => pitStore.reset(), () => pitStore.isSubmitting);

	if (!eventId || !teamNum || !event || !game || !pitScoutingAttributes || !hasDraft || pitStore.draftEventId !== eventId || pitStore.draftTeamNumber !== teamNum || pitStore.draftOwnerId !== userStore.user?.uid) {
		return <Title>Pit form unavailable. Go back and select a team.</Title>;
	}

	return <KeyboardAwareScrollView ScrollViewComponent={BodyScroll} bottomOffset={60} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
		<PitForm {...game} data={data} setData={updateValue} />
		<BottomSafeArea>
			<BeautifulButton
				label={isSubmitting ? "Saving report…" : "Submit Pit Report"}
				disabled={isSubmitting}
				icon="cloud-upload"
				onPress={() => pitStore.submitToFirebase(teamNum, eventId).then(sent => sent && router.dismissTo(`/scouter/${eventId}`))} />
		</BottomSafeArea>
	</KeyboardAwareScrollView>;
});
