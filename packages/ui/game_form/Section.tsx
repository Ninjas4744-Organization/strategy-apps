import type {ScoringSection} from "../../frc-games/types";
import {IconContainer} from "../styles/IconContainer";
import {Title} from "../styles/Text";
import {Icon} from "../components/Icon";
import styled from "styled-components/native";
import {GameField} from "./game_field";
import {observer} from "mobx-react-lite";

type SectionProps = ScoringSection & {
	data: Record<string, any>;
	setData: (key: string, value: any) => void;
	pageNum: number;
};

const SectionContainer = styled.View<{ $color: string }>`
	margin: 8px;
	padding: 12px;
	background-color: ${({theme}) => theme.card};
	gap: 10px;
	border-radius: 16px;
	border-width: 1px;
	border-color: ${({$color}) => $color}66;
	display: flex;
	flex-direction: column;
`;

const SectionHeader = styled.View`
	gap: 10px;
	border-radius: 16px;
	display: flex;
	flex-direction: row;
	align-items: center;
`;

export const Section = observer(({color, icon, title, fields, data, setData, pageNum}: SectionProps) => {
	return <SectionContainer $color={color}>
		<SectionHeader>
			<IconContainer style={{padding: 7}}>
				<Icon name={icon} size={24} color={color} />
			</IconContainer>
			<Title style={{fontSize: 20, flexShrink: 1}}>{title}</Title>
		</SectionHeader>
		{Object.entries(fields).map(([id, field]) => (
			<GameField key={id} {...field} id={id} data={data} setData={(key, value) => setData(key, value)} pageNum={pageNum} />
		))}
	</SectionContainer>;
});
