import React from "react";
import {View} from "react-native";
import styled from "styled-components/native";
import {CounterValue} from "./Couter";
import {Icon} from "../../../components/Icon";
import {Text} from "../../../styles/Text";
import Animated, {LinearTransition} from "react-native-reanimated";

import {appendBatch, batchesOnPage, removeBatch, updateBatch, type ShooterBatch} from "./shooterBatches";
export type {ShooterBatch} from "./shooterBatches";

type BatchShooterProps = {
	value: ShooterBatch[];
	onChange: (next: ShooterBatch[]) => void;
	title: string;
	pageNum: number;
	shotPresets?: number[];
};

const Container = styled.View`
	gap: 10px;
`;
const HeaderRow = styled.View`
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
`;
const LayoutText = styled.Text`
	color: ${({theme}) => theme.text};
`;
const Label = styled(LayoutText)`font-size: 16px; font-weight: 800;`;
const SmallNote = styled.Text`
	color: ${({theme}) => theme.textMuted};
	font-size: 12px;
	font-weight: 600;
`;

const Button = styled.Pressable`
	padding: 8px 10px;
	min-height: 44px;
	min-width: 44px;
	align-items: center;
	justify-content: center;
	border-color: ${({theme}) => theme.border};
	border-radius: 10px;
	border-width: 1px;
	background-color: ${({theme}) => theme.inputBackground};
`;

const LayoutCard = styled(Animated.View)`
	border-width: 1px;
	border-radius: 14px;
	padding: 12px;
	gap: 10px;
	border-color: ${({theme}) => theme.border};
	background-color: ${({theme}) => theme.inputBackground};
`;

const LayoutRow = styled.View`flex-direction: row; flex-wrap: wrap; gap: 10px; align-items: flex-start;`;
const LayoutCol = styled.View`flex: 1; min-width: 200px; max-width: 100%; gap: 6px;`;
const LayoutTitle = styled(Text)`font-size: 12px; font-weight: 800; opacity: 0.8;`;

const InputRow = styled.View`flex-direction: row; min-width: 0px; gap: 8px; align-items: center;`;
const NumberInput = styled.TextInput`
	flex: 1;
	min-width: 0px;
	border-width: 1px;
	border-radius: 12px;
	padding: 10px 12px;
	font-size: 16px;
	border-color: ${({theme}) => theme.border};
	color: ${({theme}) => theme.text};
	background-color: ${({theme}) => theme.card};
`;
const Percent = styled(Text)`font-weight: 900; opacity: 0.8;`;

const PresetsRow = styled.View`
	flex-direction: row;
	flex-wrap: wrap;
	gap: 8px;
`;
const Chip = styled.Pressable`
	padding: 6px 10px;
	border-radius: 999px;
	border-width: 1px;
	border-color: ${({theme}) => theme.border};
	background-color: ${({theme}) => theme.card};
`;
const ChipText = styled(Text)`
	font-weight: 800;
	font-size: 12px;
`;

function clampPct(n: number) {
	if (!Number.isFinite(n)) return 0;
	return Math.max(0, Math.min(100, Math.round(n)));
}
function parsePct(text: string) {
	if (text.trim() === "") return 0;
	return clampPct(Number(text));
}
function clampInt(n: number) {
	if (!Number.isFinite(n)) return 0;
	return Math.max(0, Math.floor(n));
}
function parseIntSafe(text: string) {
	if (text.trim() === "") return 0;
	return clampInt(Number(text));
}

export const BatchShooter = ({value, onChange, title, pageNum, shotPresets = [0, 25, 50, 75, 100]}: BatchShooterProps) => {
	const [openedBatch, setOpenedBatch] = React.useState<number | null>(null);
	const all = Array.isArray(value) ? value : [];
	const batches = batchesOnPage(all, pageNum);

	const add = () => {
		const next = appendBatch(all, pageNum);
		onChange(next.batches);
		setOpenedBatch(next.batchNumber);
	};
	const remove = (i: number) => onChange(removeBatch(all, pageNum, i));
	const update = (i: number, next: Partial<ShooterBatch>) => onChange(updateBatch(all, pageNum, i, next));

	return (
		<Container>
			<HeaderRow>
				<View>
					<Label>{title}</Label>
				</View>

				<Button accessibilityRole="button" accessibilityLabel="Add fuel batch" onPress={add}>
					<Icon name="add" />
				</Button>
			</HeaderRow>

			{batches.length === 0 ? <SmallNote>No Batches Yet</SmallNote> : null}

			{batches.sort((a, b) => b.batchNumber - a.batchNumber).map((b, i) => (
				<LayoutCard key={b.batchNumber} layout={LinearTransition}>
					<HeaderRow>
						<Label>Batch #{b.batchNumber + 1}{openedBatch === b.batchNumber ? '' : `: ${b.shotPct ?? 0}% ${b.missCount ?? 0} Misses`}</Label>
						<Button accessibilityRole="button" accessibilityLabel={openedBatch === b.batchNumber ? "Finish fuel batch" : "Edit fuel batch"} onPress={() => setOpenedBatch(openedBatch === b.batchNumber ? null : b.batchNumber)}>
							<Icon name={openedBatch === b.batchNumber ? "check" : "edit"} />
						</Button>
						<Button accessibilityRole="button" accessibilityLabel="Remove fuel batch" onPress={() => remove(b.batchNumber)}>
							<Icon name="remove" />
						</Button>
					</HeaderRow>

					{openedBatch === b.batchNumber && <LayoutRow>
						<LayoutCol>
							<LayoutTitle>Shot from box (%)</LayoutTitle>

							<InputRow>
								<NumberInput
									keyboardType="numeric" accessibilityLabel="Fuel percentage shot" selectTextOnFocus
									value={String(b.shotPct ?? 0)}
									onChangeText={(t) => update(b.batchNumber, {shotPct: parsePct(t), missCount: b.missCount ?? 0})} />
								<Percent>%</Percent>
							</InputRow>

							<PresetsRow>
								{shotPresets.map((p) => (
									<Chip
										key={`shot-${i}-${p}`}
										accessibilityRole="button" accessibilityLabel={`${p}% shot`} accessibilityState={{selected: b.shotPct === p}}
										onPress={() => update(b.batchNumber, {shotPct: p, missCount: b.missCount ?? 0})}>
										<ChipText>{p}%</ChipText>
									</Chip>
								))}
							</PresetsRow>
						</LayoutCol>

						<LayoutCol>
							<LayoutTitle>Misses (within those shots)</LayoutTitle>

							<InputRow>
								<NumberInput
									keyboardType="numeric" accessibilityLabel="Missed fuel count" selectTextOnFocus
									value={String(b.missCount ?? 0)}
									onChangeText={(t) => update(b.batchNumber, {shotPct: b.shotPct ?? 0, missCount: parseIntSafe(t)})} />
							</InputRow>

							<PresetsRow>
								<CounterValue
									title="Misses"
									value={b.missCount}
									onChange={(v) => update(b.batchNumber, {shotPct: b.shotPct ?? 0, missCount: v})}
									color="#ef4444" />
							</PresetsRow>
						</LayoutCol>
					</LayoutRow>}
				</LayoutCard>
			))}
		</Container>
	);
};
