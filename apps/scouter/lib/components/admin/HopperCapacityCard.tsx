import {useEffect, useState} from "react";
import {observer} from "mobx-react-lite";
import styled from "styled-components/native";
import {BeautifulButton, CardSurface, Subtitle, Title} from "@ninjas-strategy/ui";
import {BasicInput} from "@ninjas-strategy/ui/components/BasicInput";
import {getHopperCapacity} from "@ninjas-strategy/frc-games";
import type {Team} from "@/lib/models/Team";

const Container = styled(CardSurface)`
	margin: 8px;
	padding: 16px;
	gap: 12px;
`;

export const HopperCapacityCard = observer(({team, canEdit}: {team: Team; canEdit: boolean}) => {
	const savedCapacity = getHopperCapacity(team.pitData.max_ball_capacity);
	const [value, setValue] = useState(savedCapacity === undefined ? '' : String(savedCapacity));
	const [isSaving, setIsSaving] = useState(false);
	const [error, setError] = useState('');
	const [saved, setSaved] = useState(false);

	useEffect(() => {
		setValue(savedCapacity === undefined ? '' : String(savedCapacity));
	}, [savedCapacity]);

	const save = async () => {
		if (isSaving) return;
		setError('');
		setSaved(false);
		setIsSaving(true);
		try {
			await team.saveHopperCapacity(value);
			setSaved(true);
		} catch (error) {
			setError(error instanceof Error ? error.message : 'Could not save capacity. Please retry.');
		} finally {
			setIsSaving(false);
		}
	};

	return <Container>
		<Title>Hopper capacity</Title>
		<Subtitle>{savedCapacity === undefined
			? 'Match observations are available below. Add just the hopper capacity to calculate fuel scores; no full pit report is needed. Until then, scores include known climb points only.'
			: 'Fuel scores use this capacity. You can update it here without completing a pit report.'}</Subtitle>
		{canEdit ? <>
			<BasicInput
				accessibilityLabel="Hopper capacity (balls)"
				label="Hopper capacity (balls)"
				keyboardType="number-pad"
				value={value}
				disabled={isSaving}
				error={!!error}
				onChangeText={text => {
					setValue(text);
					setSaved(false);
					setError('');
				}} />
			{error ? <Subtitle accessibilityRole="alert">{error}</Subtitle> : null}
			{saved ? <Subtitle accessibilityLiveRegion="polite">Capacity saved. Fuel scores are updated automatically.</Subtitle> : null}
			<BeautifulButton label={isSaving ? 'Saving capacity…' : 'Save capacity'} icon="save" disabled={isSaving || !value.trim()} onPress={save} />
		</> : <Subtitle>{savedCapacity === undefined ? 'Capacity can be added while reports are open.' : `${savedCapacity} balls`}</Subtitle>}
	</Container>;
});
