import {PitDraftRecovery} from "@/lib/components/PitDraftRecovery";
import {MatchDraftRecovery} from "@/lib/components/MatchDraftRecovery";
import {PendingReports} from "@/lib/components/PendingReports";
import {PwaReadiness} from "@/lib/components/PwaReadiness";
import {observer} from "mobx-react-lite";
import {Card, CardSurface, FormDialog, Row, IconContainer, Icon, Title, FlexGrow, Subtitle, showSnackbar} from "@ninjas-strategy/ui";
import {useCallback, useState} from "react";
import gameStore, {MAX_QUALIFICATION_MATCH_NUMBER} from "@/lib/stores/gameStore";
import eventsStore from "@/lib/stores/eventsStore";
import {Href, useFocusEffect, useLocalSearchParams, useRouter} from "expo-router";
import {ScrollView, TouchableOpacity} from "react-native";
import {useIsFocused} from "expo-router/react-navigation";
import {games} from "@ninjas-strategy/frc-games";
import pitStore from "@/lib/stores/pitStore";
import assignmentsStore from "@/lib/stores/assignmentsStore";
import eventActiveUsersStore from "@/lib/stores/eventActiveUsersStore";
import eventMatchesStore from "@/lib/stores/eventMatchesStore";
import userStore from "@/lib/stores/userStore";
import styled from "styled-components/native";

type GameInputFormData = {
	teamNumber: string | number;
	gameNumber: string | number;
};

type PitInputFormData = {
	teamNumber: string | number;
}

const normalizeNumberInput = (value: string | number) => Number(String(value).trim());

const isEventTeam = (teamNumber: number, teams: string[]) => teams.includes(`frc${teamNumber}`);

const isPositiveInteger = (value: number) => Number.isInteger(value) && value > 0;

const scrollContentStyle = {paddingBottom: 24};

export default observer(function ScouterIndex() {
	const router = useRouter();
	const isFocused = useIsFocused();
	const {eventId: eventIdParam} = useLocalSearchParams();
	const eventId = Array.isArray(eventIdParam) ? eventIdParam[0] : eventIdParam;
	const {startGame} = gameStore;
	const {startPit} = pitStore;
	const [showGameDialog, setShowGameDialog] = useState<boolean>(false);
	const [showPracticeDialog, setShowPracticeDialog] = useState<boolean>(false);
	const [showPitDialog, setShowPitDialog] = useState<boolean>(false);

	const event = eventId ? eventsStore.events[eventId] : undefined;
	const hasTeams = !!event?.teams?.length;
	const hasPitScouting = !!(event && games[event.year]?.pitScoutingAttributes);
	const canSubmitReports = !!event && !!games[event.year] && (!!userStore.user?.isAnonymous || (event.active !== false && eventActiveUsersStore.isCurrentUserActive));
	const hasQualificationSchedule = eventMatchesStore.qualificationMatchesList.length > 0;
	const hasPracticeSchedule = eventMatchesStore.practiceMatchesList.length > 0;

	useFocusEffect(useCallback(() => {
		if (!eventId || eventId === 'undefined') {
			return;
		}

		assignmentsStore.subscribeForScouter(eventId);
		eventActiveUsersStore.subscribeForEvent(eventId);
		eventMatchesStore.subscribeForEvent(eventId);
		return () => {
			assignmentsStore.unsubscribe();
			eventActiveUsersStore.unsubscribe();
			eventMatchesStore.unsubscribe();
		};
	}, [eventId]));

	const showReportsUnavailable = () => {
		if (event && !games[event.year]) {
			showSnackbar('Scouting for this game year is not configured.');
			return;
		}
		if (eventActiveUsersStore.isLoading) {
			showSnackbar('Checking your event access…');
			return;
		}
		if (event?.active === false) {
			showSnackbar('This event is closed for new reports.');
			return;
		}

		if (!eventActiveUsersStore.isCurrentUserActive && !userStore.user?.isAnonymous) {
			showSnackbar('You are not active for this event.');
		}
	};

	const scoutGame = async (data: GameInputFormData, matchType: "qualification" | "practice" = "qualification") => {
		if (!eventId || eventId === 'undefined' || !event)
			return false;
		if (!canSubmitReports) {
			showReportsUnavailable();
			return false;
		}
		if (!hasTeams) {
			showSnackbar('This event does not have teams loaded yet.');
			return false;
		}

		const teamNumber = normalizeNumberInput(data.teamNumber);
		const gameNumber = normalizeNumberInput(data.gameNumber);
		if (!isPositiveInteger(teamNumber) || !isEventTeam(teamNumber, event.teams)) {
			showSnackbar('Choose a valid team from this event.');
			return false;
		}
		if (!isPositiveInteger(gameNumber) || gameNumber > MAX_QUALIFICATION_MATCH_NUMBER) {
			showSnackbar('Enter a valid qualification match number.');
			return false;
		}

		if (!await startGame(eventId, teamNumber.toString(), gameNumber.toString(), event.year, matchType)) return false;
		setShowGameDialog(false);
		setShowPracticeDialog(false);
		router.push(`/scouter/${eventId}/game/0`);
	};

	const scoutAssignedGame = async (teamNumber: string, gameNumber: string, matchType: "qualification" | "practice" = "qualification") => {
		if (!eventId || eventId === 'undefined' || !event || !gameNumber)
			return;
		if (!canSubmitReports) {
			showReportsUnavailable();
			return;
		}

		if (!isPositiveInteger(Number(teamNumber)) || !isEventTeam(Number(teamNumber), event.teams) || !isPositiveInteger(Number(gameNumber)) || Number(gameNumber) > MAX_QUALIFICATION_MATCH_NUMBER) {
			showSnackbar('This assignment has invalid team or match data.');
			return;
		}
		if (!await startGame(eventId, String(Number(teamNumber)), String(Number(gameNumber)), event.year, matchType)) return false;
		router.push(`/scouter/${eventId}/game/0`);
	};

	const openMatchSelector = (matchType: "qualification" | "practice") => {
		if (!eventId || eventId === 'undefined')
			return;
		if (!canSubmitReports) {
			showReportsUnavailable();
			return;
		}

		router.push(`/scouter/${eventId}/matches/${matchType}` as Href);
	};

	const openGameScouting = () => {
		if (!canSubmitReports) {
			showReportsUnavailable();
			return;
		}
		if (!hasTeams) {
			showSnackbar('This event does not have teams loaded yet.');
			return;
		}
		if (hasQualificationSchedule) {
			openMatchSelector("qualification");
			return;
		}

		setShowGameDialog(true);
	};

	const openPracticeScouting = () => {
		if (!canSubmitReports) {
			showReportsUnavailable();
			return;
		}
		if (!hasTeams) {
			showSnackbar('This event does not have teams loaded yet.');
			return;
		}
		if (hasPracticeSchedule) {
			openMatchSelector("practice");
			return;
		}

		setShowPracticeDialog(true);
	};

	const scoutPit = async (data: PitInputFormData) => {
		if (!eventId || eventId === 'undefined' || !event)
			return false;
		if (!canSubmitReports) {
			showReportsUnavailable();
			return false;
		}
		if (!hasTeams) {
			showSnackbar('This event does not have teams loaded yet.');
			return false;
		}

		const teamNumber = normalizeNumberInput(data.teamNumber);
		if (!isPositiveInteger(teamNumber) || !isEventTeam(teamNumber, event.teams)) {
			showSnackbar('Choose a valid team from this event.');
			return false;
		}

		if (!await startPit(event.year, eventId, String(teamNumber))) return false;
		setShowPitDialog(false);
		router.push(`/scouter/${eventId}/pit/${teamNumber}` as Href);
	};

	return <>
		<ScrollView contentContainerStyle={scrollContentStyle}>
			<PendingReports />
			<PwaReadiness eventId={eventId} />
			{eventId && <MatchDraftRecovery eventId={eventId} />}
			{eventId && <PitDraftRecovery eventId={eventId} />}
			{isFocused && !canSubmitReports && (
				<MessageCard>
					<Row>
						<IconContainer>
							<Icon name={event?.active === false ? "lock" : "person-off"} size={28} />
						</IconContainer>
						<AssignmentText>
							<Title>{eventActiveUsersStore.isLoading ? "Checking event access" : event && !games[event.year] ? "Unsupported game year" : event?.active === false ? "Reports closed" : "You are inactive for this event"}</Title>
							<Subtitle>{eventActiveUsersStore.isLoading ? "Please wait while access is checked." : event && !games[event.year] ? "This event does not have a configured game form." : event?.active === false ? "Admins can still review stats, but new reports are disabled." : "Ask your team admin to activate you before scouting this event."}</Subtitle>
						</AssignmentText>
					</Row>
				</MessageCard>
			)}
			{!hasTeams && (
				<MessageCard>
					<Row>
						<IconContainer>
							<Icon name="groups" size={28} />
						</IconContainer>
						<AssignmentText>
							<Title>No teams available</Title>
							<Subtitle>This event does not have a team list yet.</Subtitle>
						</AssignmentText>
					</Row>
				</MessageCard>
			)}
			{assignmentsStore.assignmentsList.length > 0 && (
				<AssignmentsSection>
					<Title>Your Assigned Games</Title>
					{assignmentsStore.assignmentsList.map(assignment => (
						<TouchableOpacity
							key={assignment.id}
							onPress={() => scoutAssignedGame(assignment.teamNumber, assignment.matchNumber)}>
							<AssignmentCard>
								<Row>
									<IconContainer>
										<Icon name="assignment" size={28} />
									</IconContainer>
									<AssignmentText>
										<Title>{assignment.matchTitle}</Title>
										<Subtitle>Team {assignment.teamNumber}</Subtitle>
									</AssignmentText>
									<FlexGrow />
									<Icon name="chevron-right" size={24} />
								</Row>
							</AssignmentCard>
						</TouchableOpacity>
					))}
				</AssignmentsSection>
			)}
			<TouchableOpacity onPress={openGameScouting}>
				<Card>
					<Row>
						<IconContainer>
							<Icon name="sports-esports" size={32} />
						</IconContainer>
						<Title>Game Scouting</Title>
						<FlexGrow />
						<Icon name="chevron-right" size={24} />
					</Row>
				</Card>
			</TouchableOpacity>
			<TouchableOpacity onPress={openPracticeScouting}>
				<Card>
					<Row>
						<IconContainer>
							<Icon name="science" size={32} />
						</IconContainer>
						<Title>Practice Scouting</Title>
						<FlexGrow />
						<Icon name="chevron-right" size={24} />
					</Row>
				</Card>
			</TouchableOpacity>
			{hasPitScouting ? <TouchableOpacity onPress={() => canSubmitReports ? hasTeams ? setShowPitDialog(true) : showSnackbar('This event does not have teams loaded yet.') : showReportsUnavailable()}>
				<Card>
					<Row>
						<IconContainer>
							<Icon name="checklist" size={32}/>
						</IconContainer>
						<Title>Pit Scouting</Title>
						<FlexGrow/>
						<Icon name="chevron-right" size={24}/>
					</Row>
				</Card>
			</TouchableOpacity> : (
				<MessageCard>
					<Row>
						<IconContainer>
							<Icon name="info" size={28} />
						</IconContainer>
						<AssignmentText>
							<Title>Pit scouting unavailable</Title>
							<Subtitle>This game definition does not include a pit scouting form.</Subtitle>
						</AssignmentText>
					</Row>
				</MessageCard>
			)}
		</ScrollView>
		<FormDialog<GameInputFormData>
			visible={showGameDialog}
			onDismiss={() => setShowGameDialog(false)}
			title={`Scout a game`}
			onSubmit={scoutGame}
			fields={[
				{
					name: "teamNumber",
					label: "Team Number",
					type: 'team',
					rules: {
						required: 'Choose a team.',
						validate: value => {
							const teamNumber = normalizeNumberInput(value);
							return isPositiveInteger(teamNumber) && isEventTeam(teamNumber, event?.teams ?? []) ? true : 'Choose a valid team from this event.';
						},
					},
					teams: event?.teams || [],
				},
				{
					name: "gameNumber",
					label: 'Game Number',
					type: 'number',
					iconLeft: 'sports-esports',
					rules: {
						required: 'Enter a match number.',
						validate: value => {
							const gameNumber = normalizeNumberInput(value);
							return isPositiveInteger(gameNumber) && gameNumber <= MAX_QUALIFICATION_MATCH_NUMBER ? true : 'Enter a valid qualification match number.';
						},
					},
				}
			]} />
		<FormDialog<GameInputFormData>
			visible={showPracticeDialog}
			onDismiss={() => setShowPracticeDialog(false)}
			title="Scout a practice match"
			onSubmit={data => scoutGame(data, "practice")}
			fields={[
				{
					name: "teamNumber",
					label: "Team Number",
					type: 'team',
					rules: {
						required: 'Choose a team.',
						validate: value => {
							const teamNumber = normalizeNumberInput(value);
							return isPositiveInteger(teamNumber) && isEventTeam(teamNumber, event?.teams ?? []) ? true : 'Choose a valid team from this event.';
						},
					},
					teams: event?.teams || [],
				},
				{
					name: "gameNumber",
					label: 'Practice Match Number',
					type: 'number',
					iconLeft: 'science',
					rules: {
						required: 'Enter a practice match number.',
						validate: value => {
							const gameNumber = normalizeNumberInput(value);
							return isPositiveInteger(gameNumber) && gameNumber <= MAX_QUALIFICATION_MATCH_NUMBER ? true : 'Enter a valid practice match number.';
						},
					},
				}
			]} />
		<FormDialog<PitInputFormData>
			visible={showPitDialog}
			onDismiss={() => setShowPitDialog(false)}
			title="Scout a team"
			onSubmit={scoutPit}
			fields={[
				{
					name: "teamNumber",
					label: "Team Number",
					type: 'team',
					rules: {
						required: 'Choose a team.',
						validate: value => {
							const teamNumber = normalizeNumberInput(value);
							return isPositiveInteger(teamNumber) && isEventTeam(teamNumber, event?.teams ?? []) ? true : 'Choose a valid team from this event.';
						},
					},
					teams: event?.teams || [],
				},
			]} />
	</>;
});

const AssignmentsSection = styled.View`
	margin: 8px 0;
`;

const AssignmentCard = styled(CardSurface)`
	margin: 8px 16px;
	padding: 16px;
`;

const MessageCard = styled(CardSurface)`
	margin: 8px 16px;
	padding: 16px;
`;

const AssignmentText = styled.View`
	flex-shrink: 1;
	gap: 4px;
`;
