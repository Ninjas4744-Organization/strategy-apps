import styled from "styled-components/native";
import {CardSurface, Icon, Subtitle, TextSection, Title} from "@ninjas-strategy/ui";
import {IconContainer} from "@ninjas-strategy/ui/styles/IconContainer";
import {appColors} from "@ninjas-strategy/ui";
import {MaterialIcon} from "@ninjas-strategy/ui/interfaces/MaterialIcon";

type SectionTitleProps = {
	title: string;
	subtitle: string;
	icon?: MaterialIcon;
	compact?: boolean;
};

const Container = styled(CardSurface)<{$compact: boolean}>`
	margin: ${({$compact}) => $compact ? "4px 8px" : "16px"};
	padding: ${({$compact}) => $compact ? "10px 12px" : "20px"};
	gap: 10px;
	display: flex;
	flex-direction: row;
	align-items: center;
`;

const PageIcon = styled(Icon)`
	font-size: 24px;
	color: ${appColors.green500};
`;

export const PageTitle = ({title, subtitle, icon, compact = false}: SectionTitleProps) => {
	return <Container $compact={compact}>
		{icon && <IconContainer style={compact ? {padding: 7} : undefined}>
			<PageIcon name={icon}/>
		</IconContainer>}
		<TextSection style={compact ? {padding: 0} : undefined}>
			<Title style={compact ? {fontSize: 20} : undefined}>{title}</Title>
			<Subtitle>{subtitle}</Subtitle>
		</TextSection>
	</Container>;
};
