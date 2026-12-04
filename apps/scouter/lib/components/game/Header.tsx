import styled from "styled-components/native";
import {Title, Subtitle, Icon, iconContainerStyle} from "@ninjas-strategy/ui";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import type {EdgeInsets} from "react-native-safe-area-context";
import {appColors} from "@ninjas-strategy/ui";
import {observer} from "mobx-react-lite";
import {Href, useRouter} from "expo-router";
import eventsStore from "@/lib/stores/eventsStore";
import {games} from "@ninjas-strategy/frc-games";
import {type Route} from "expo-router/react-navigation";
import gameStore from "@/lib/stores/gameStore";

type HeaderProps = {
	route: Route<string>;
	eventId: string;
};

type RouteParams = {
	eventId?: string | string[];
	pageNum?: string | string[];
	teamNum?: string | string[];
	matchType?: string | string[];
};

const HeaderContainer = styled.View<{insets: EdgeInsets}>`
	padding-top: ${props => Math.max(props.insets.top, 8)}px;
	margin: 8px 12px;
	display: flex;
	flex-direction: row;
	align-items: center;
`;

const HeaderText = styled.View`
	flex: 1;
	min-width: 0;
	margin: 0 12px;
	gap: 3px;
`;
const HeaderTitle = styled(Title)`font-size: 20px;`;

const PageIcon = styled(Icon)`
	font-size: 24px;
	color: ${appColors.blue500};
`;

const PageIconContainer = styled.TouchableOpacity`
	${iconContainerStyle};
`;

const NextPageIconContainer = styled.TouchableOpacity`
	${iconContainerStyle};
`;

export const Header = observer(({route, eventId}: HeaderProps) => {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const {pageNum: pageNumParam, teamNum: teamNumParam, matchType: matchTypeParam} = (route.params ?? {}) as RouteParams;
	const pageNum = Array.isArray(pageNumParam) ? pageNumParam[0] : pageNumParam;
	const teamNum = Array.isArray(teamNumParam) ? teamNumParam[0] : teamNumParam;
	const matchType = Array.isArray(matchTypeParam) ? matchTypeParam[0] : matchTypeParam;
	const {teamNumber, gameNumber, matchType: currentMatchType} = gameStore;
	const event = eventId ? eventsStore.events[eventId] : undefined;

	if (!event) {
		return <HeaderContainer insets={insets}>
			<HeaderText>
				<Title>Loading event</Title>
			</HeaderText>
		</HeaderContainer>;
	}

	const page = parseInt(pageNum ?? '0');
	const yearGame = games[event.year];
	const back = () => {
		if (router.canGoBack()) router.back();
		else router.replace((route.name === 'index' ? '/scouter' : `/scouter/${eventId}`) as Href);
	};

	return <HeaderContainer insets={insets}>
		{route.name === 'index' && <>
			<PageIconContainer onPress={back} accessibilityRole="button" accessibilityLabel="Go back"><PageIcon name="arrow-back" /></PageIconContainer>
			<HeaderText>
				<HeaderTitle>{event.name}</HeaderTitle>
				<Subtitle>{event.year}</Subtitle>
			</HeaderText></>}
		{route.name.startsWith('game') && <>
			<PageIconContainer onPress={back} accessibilityRole="button" accessibilityLabel="Go back">
				<PageIcon name="arrow-back"/>
			</PageIconContainer>
			<HeaderText>
				<HeaderTitle numberOfLines={1}>Team {teamNumber}</HeaderTitle>
				<Subtitle numberOfLines={1}>{currentMatchType === "practice" ? "Practice" : "Qualification"} {gameNumber} · {page + 1}/{yearGame?.pages.length ?? 1}</Subtitle>
			</HeaderText>
			{gameStore.hasDraft && yearGame && page < yearGame.pages.length - 1 && <NextPageIconContainer onPress={() => router.push(`/scouter/${eventId}/game/${page + 1}` as Href)} accessibilityRole="button" accessibilityLabel="Next scouting page">
				<PageIcon name="arrow-forward"/>
			</NextPageIconContainer>}
		</>}
		{route.name.startsWith('pit') && <>
			<PageIconContainer onPress={back} accessibilityRole="button" accessibilityLabel="Go back"><PageIcon name="arrow-back" /></PageIconContainer>
			<HeaderText>
				<HeaderTitle>Pit · Team {teamNum}</HeaderTitle>
				<Subtitle>{event.name}</Subtitle>
			</HeaderText></>}
		{route.name.startsWith('matches') && <>
			<PageIconContainer onPress={back} accessibilityRole="button" accessibilityLabel="Go back">
				<PageIcon name="arrow-back"/>
			</PageIconContainer>
			<HeaderText>
				<HeaderTitle>{matchType === "practice" ? "Practice Matches" : "Qualification Matches"}</HeaderTitle>
				<Subtitle>{event.name}</Subtitle>
			</HeaderText>
		</>}
	</HeaderContainer>;
});
