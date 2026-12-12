import {Game} from "@/lib/models/Game";
import styled from "styled-components/native";
import {useState} from "react";
import {TouchableOpacity} from "react-native";
import {Card, CardTitle, Row, Icon, Subtitle} from "@ninjas-strategy/ui";
import {BreakdownSection, ScoreItem} from "./Breakdown";
import {chunkArray} from "@/lib/utilities";

import type {VisionMatch} from '@/lib/vision/client';
import {VisionGame} from './VisionAnalysis';

type DetailedGameProps = {
	game: Game;
	vision?: VisionMatch;
}

const FlexGrow = styled.View`
	flex-grow: 1;
`;

export const DetailedGame = ({game, vision}: DetailedGameProps) => {
	const [expanded, setExpanded] = useState(false);
	return <Card>
		<Row>
			<CardTitle>Game {game.gameNumber}</CardTitle>
			<FlexGrow />
			<TouchableOpacity onPress={() => setExpanded(!expanded)}>
				<Icon name={`keyboard-arrow-${expanded ? 'up' : 'down'}`} />
			</TouchableOpacity>
		</Row>
		<Row>
			<Subtitle>Total Score{game.isScoreComplete ? '' : ' (partial)'}: {game.totalScore} • {game.timestamp.toDateString()}</Subtitle>
			<FlexGrow />
		</Row>
		{expanded && <><ExpandedGameView game={game}/>{vision && <VisionGame match={vision} game={game}/>}</>}
	</Card>;
};

const ExpandedGameView = ({game}: DetailedGameProps) => {
	const {gameDetailedBreakdowns} = game.game;
	return <>
		<ScoreSummary game={game}/>
		{gameDetailedBreakdowns.map((breakdown, index) => (
			<BreakdownSection<Game>
				key={'game-' + game.gameNumber + '-breakdown-' + index}
				title={breakdown.title}
				stats={breakdown.stats}
				extraStats={breakdown.extraStats}
				item={game} />
		))}
	</>;
};

const ScoreSummary = ({game}: DetailedGameProps) => {
	const {scoreSummary} = game.game;

	const rows = chunkArray(scoreSummary, 2);

	return <Card>
		<CardTitle>Score Summary</CardTitle>
		{rows.map((row, rowIndex) => (
			<Row
				key={'game-' + game.gameNumber + '-summary-row-' + rowIndex}>
				{row.map((stat, statIndex) => (
					<ScoreItem
						key={'game-' + game.gameNumber + '-summary-' + statIndex}
						label={stat.label(game)}
						score={stat.val(game)}
						color={stat.color} />
				))}
			</Row>
		))}
	</Card>;
};

