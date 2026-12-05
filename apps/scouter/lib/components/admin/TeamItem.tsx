import styled from "styled-components/native";
import {Subtitle, Title, Icon, CardSurface} from "@ninjas-strategy/ui";
import {useGlobalSearchParams, useRouter} from "expo-router";
import {appColors} from "@ninjas-strategy/ui";
import {Team} from "@/lib/models/Team";
import {observer} from "mobx-react-lite";
import {TeamItemSkeleton} from "@/lib/components/admin/TeamItemSkeleton";
import {TouchableOpacity} from "react-native";

type TeamItemProps = {
	index: number,
	team: Team;
	averageTotalScore: string,
};

const TeamItemContainer = styled(CardSurface)`
	margin: 8px;
	padding: 20px;
	display: flex;
	flex-direction: row;
	align-items: center;
`;

const getRankColor = (rank: number) => {
	switch (rank) {
		case 1:
			return appColors.amber500;
		case 2:
			return appColors.grey400;
		case 3:
			return appColors.brown300;
		default:
			return appColors.blue500;
	}
};

const Rank = styled.View<{color: string}>`
	height: 40px;
	width: 40px;
	border-radius: 8px;
	background-color: ${props => props.color};
	justify-content: center;
	align-items: center;
`;

const Details = styled.View`
	display: flex;
	flex-direction: column;
	flex-grow: 1;
`;

const NavigationButtons = styled.View`
	display: flex;
	flex-direction: column;
	gap: 20px;
`;

export const TeamItem = observer(({index, team, averageTotalScore}: TeamItemProps) => {
	const {eventId: eventIdParam} = useGlobalSearchParams();
	const router = useRouter();
	const {teamNumber, games, isLoading} = team;
	const eventId = Array.isArray(eventIdParam) ? eventIdParam[0] : eventIdParam;

	if (isLoading)
		return <TeamItemSkeleton />;

	return (
		<TouchableOpacity onPress={() => {
			if (!eventId || eventId === 'undefined') return;
			router.push(`/admin/${eventId}/team/${teamNumber}`);
		}}>
			<TeamItemContainer>
				<Rank color={getRankColor(index + 1)}>
					<Title>{index + 1}</Title>
				</Rank>
				<Details>
					<Title>{teamNumber}</Title>
					<Subtitle>{`${games.length} games • Avg: ${averageTotalScore} points${team.isScoreComplete ? '' : ' (partial)'}`}</Subtitle>
					{!team.isScoreComplete && <Subtitle>Add hopper capacity to include fuel scores</Subtitle>}
				</Details>
				<NavigationButtons>
					<Icon name="chevron-right" />
				</NavigationButtons>
			</TeamItemContainer>
		</TouchableOpacity>
	);
});
