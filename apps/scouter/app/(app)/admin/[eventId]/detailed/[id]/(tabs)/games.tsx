import {observer} from 'mobx-react-lite';
import {useGlobalSearchParams} from 'expo-router';
import {FlatList} from 'react-native';
import {DetailedGame} from '@/lib/components/admin/detailed/DetailedGame';
import {FocusWrapper} from '@ninjas-strategy/ui/styles/misc';
import {Card, CardTitle} from '@ninjas-strategy/ui';
import {useContext} from 'react';
import {EventContext, EventStore} from '@/lib/stores/eventStore';
import userStore from '@/lib/stores/userStore';
import {VisionGame, VisionSummary, useVisionTeam} from '@/lib/components/admin/detailed/VisionAnalysis';

export default observer(function DetailedGames() {
	const {id} = useGlobalSearchParams();
	const {teams, eventId} = useContext(EventContext) as EventStore;
	const teamNumber = Number.parseInt(id as string);
	const team = teams[teamNumber];
	const {snapshot, error} = useVisionTeam(eventId, teamNumber, userStore.user?.uid);
	if (!team) return null;
	const vision = new Map((snapshot?.data.matches || []).filter(match => match.comp_level === 'qm')
		.map(match => [String(match.match_number), match]));
	const human = new Map(team.games.map(game => [game.gameNumber, game]));
	const numbers = Array.from(new Set([...human.keys(), ...vision.keys()])).sort((a, b) => Number(a) - Number(b));
	return <FocusWrapper>
		<FlatList
			data={numbers}
			ListHeaderComponent={<VisionSummary snapshot={snapshot} games={team.games} error={error} year={Number(eventId.slice(0, 4))} />}
			renderItem={({item}) => {
				const game = human.get(item);
				const match = vision.get(item);
				return game ? <DetailedGame game={game} vision={match} /> :
					<Card><CardTitle>Game {item} · video analysis</CardTitle><VisionGame match={match} /></Card>;
			}}
			keyExtractor={item => item}/>
	</FocusWrapper>;
});
