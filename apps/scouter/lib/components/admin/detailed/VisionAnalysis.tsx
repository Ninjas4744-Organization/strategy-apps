import {useCallback, useEffect, useState} from 'react';
import {useFocusEffect} from 'expo-router';
import {View, Pressable} from 'react-native';
import Svg, {G, Polyline, Rect} from 'react-native-svg';
import {Card, CardTitle, Subtitle} from '@ninjas-strategy/ui';
import {Game} from '@/lib/models/Game';
import {cachedTeam, loadTeam, visionApiUrl, visionRequest} from '@/lib/vision/service';
import {fuelPoints, mean, Snapshot, VisionMatch} from '@/lib/vision/client';
import {humanFuel} from '@/lib/vision/comparison';

const fmt = (value: number | null) => value === null ? '—' : value.toFixed(1);

export function useVisionTeam(event: string, team: number, uid?: string) {
	const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
	const [error, setError] = useState('');
	useFocusEffect(useCallback(() => {
		let active = true;
		let busy = false;
		setSnapshot(null);
		setError('');
		if (!visionApiUrl || !uid) {
			if (visionApiUrl) setError('Video analysis requires a signed-in, approved account.');
			return () => {
				active = false;
			};
		}
		const refresh = async () => {
			if (busy) return;
			busy = true;
			try {
				const next = await loadTeam(event, team);
				if (active) {
					setSnapshot(next); setError('');
				}
			} catch (reason) {
				if (active) {
					setSnapshot(null);
					setError(reason instanceof Error ? reason.message : 'Video analysis unavailable.');
				}
			} finally {
				busy = false;
			}
		};
		void cachedTeam(event, team).then(saved => {
			if (active && saved) setSnapshot(saved);
		}).finally(() => {
			if (active) void refresh();
		});
		const timer = setInterval(() => {
			void refresh();
		}, 60000);
		return () => {
			active = false; clearInterval(timer);
		};
	}, [event, team, uid]));
	return {snapshot, error};
}

export function VisionSummary({snapshot, games, error, year}: {snapshot: Snapshot | null; games: Game[]; error: string; year: number}) {
	if (!visionApiUrl) return null;
	const matches = snapshot?.data.matches.filter(match => match.comp_level === 'qm') || [];
	const humanValues = games.map(game => humanFuel(game, year)).filter(value => value !== null);
	const visionValues = matches.map(match => fuelPoints(match, 'total_points')).filter(value => value !== null);
	return <Card>
		<CardTitle>Video analysis</CardTitle>
		<Subtitle>{error || (snapshot ? `${snapshot.cached ? 'Saved offline data' : 'Updated'} · ${new Date(snapshot.savedAt).toLocaleString()}` : 'Loading video analysis…')}</Subtitle>
		{snapshot && <>
			<Subtitle>Qualification fuel estimates · human {fmt(mean(humanValues))} ({humanValues.length} games) · video {fmt(mean(visionValues))} ({visionValues.length} games)</Subtitle>
			<Subtitle>Sources are calculated separately. Human estimates use pit capacity; video points use attributed fuel.</Subtitle>
		</>}
	</Card>;
}

export function VisionGame({match, game}: {match?: VisionMatch; game?: Game}) {
	if (!match) return <Subtitle>No published video analysis for this game.</Subtitle>;
	const robot = match.robots[0]!;
	const is2026 = match.year === 2026;
	const movement = robot.metrics.movement?.data;
	return <View style={{gap: 8, paddingVertical: 12}}>
		<CardTitle>Human / video analysis</CardTitle>
		{is2026 && <>
			<Subtitle>Fuel total · human {fmt(humanFuel(game, match.year))} · video {fmt(fuelPoints(match, 'total_points'))}</Subtitle>
			<Subtitle>Fuel auto · video {fmt(fuelPoints(match, 'auto_points'))} · teleop incl. endgame {fmt(fuelPoints(match, 'teleop_points'))}</Subtitle>
		</>}
		{movement && <Subtitle>Movement · {String(movement.moving_s ?? '—')} s · coverage {String(movement.coverage ?? '—')}</Subtitle>}
		<Subtitle>{robot.quality.attribution_invalidated ? 'Identity corrected; fuel attribution needs regeneration. ' : ''}{robot.quality.legacy_labels ? 'Legacy identity labels. ' : ''}Missing values are unknown.</Subtitle>
		<Subtitle>Analysis {new Date(match.generated_at).toLocaleString()} · revision {match.revision.slice(0, 8)}</Subtitle>
		<RobotPath key={match.revision} match={match} />
	</View>;
}

type PathDetail = {robot?: {path?: {x?: number[]; y?: number[]; segments?: number[][]}}; path_frame?: {field_m?: number[]}};
function RobotPath({match}: {match: VisionMatch}) {
	const [detail, setDetail] = useState<PathDetail | null>(null);
	const [error, setError] = useState('');
	const [loading, setLoading] = useState(false);
	useEffect(() => {
		setDetail(null); setError('');
	}, [match.revision]);
	const team = match.robots[0]!.team_number;
	const load = async () => {
		setLoading(true);
		try {
			const response = await visionRequest(`/v1/events/${match.event_key}/matches/${match.match_key}/details/${team}?revision=${match.revision}`);
			setDetail(await response.json() as PathDetail);
			setError('');
		} catch {
			setError('Path is currently unavailable.');
		} finally {
			setLoading(false);
		}
	};
	const path = detail?.robot?.path;
	const [length, width] = detail?.path_frame?.field_m || [];
	const segments = path?.segments || (path?.x?.length ? [[0, path.x.length]] : []);
	return <>
		<Pressable onPress={() => {
			void load();
		}} disabled={loading} accessibilityRole="button">
			<Subtitle>{loading ? 'Loading path…' : 'Show robot path'}</Subtitle>
		</Pressable>
		{!!error && <Subtitle>{error}</Subtitle>}
		{path && length && width ? <Svg width="100%" height={180} viewBox={`0 0 ${length} ${width}`}>
			<Rect width={length} height={width} fill="#132c26" stroke="#71998a" strokeWidth={0.03} />
			<G transform={`translate(0 ${width}) scale(1 -1)`}>
				{segments.map(([start, end], index) => <Polyline key={index}
					points={(path.x || []).slice(start, end + 1).map((x, i) => `${x},${path.y?.[start + i] ?? 0}`).join(' ')}
					fill="none" stroke="#71f1bd" strokeWidth={0.06} />)}
			</G>
		</Svg> : null}
	</>;
}
