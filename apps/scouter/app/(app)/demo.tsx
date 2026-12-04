import {observer} from "mobx-react-lite";
import {Card, Row, IconContainer, Icon, Title, FlexGrow, Subtitle, useThemeBundle} from "@ninjas-strategy/ui";
import {Redirect, Stack, useRouter} from "expo-router";
import {TouchableOpacity} from "react-native";
import userStore from "@/lib/stores/userStore";

export default observer(function DemoRouter() {
	const router = useRouter();
	const {signOut, isDemo} = userStore;
	const {appTheme} = useThemeBundle();

	if (!isDemo) return <Redirect href="/(app)" />;
	return <>
		<Stack.Screen
			options={{
				headerStyle: {backgroundColor: appTheme.surface},
				headerTintColor: appTheme.text,
				headerTitleStyle: {color: appTheme.text},
				contentStyle: {backgroundColor: 'transparent'},
				headerShown: true,
				title: 'The Ninja Scouter Demo',
				headerBackVisible: false,
			}}/>
		<Card>
			<Title>Try Scouter without an account</Title>
			<Subtitle>Explore a sample competition in both views. All data and changes are local to this demo session. Nothing is uploaded.</Subtitle>
		</Card>
		<TouchableOpacity onPress={() => router.push('/(app)/scouter')}>
			<Card>
				<Row>
					<IconContainer>
						<Icon name="list" size={32} />
					</IconContainer>
					<Title>Scouter View</Title>
					<FlexGrow />
					<Icon name="chevron-right" size={24} />
				</Row>
			</Card>
		</TouchableOpacity>
		<TouchableOpacity onPress={() => router.push('/(app)/admin')}>
			<Card>
				<Row>
					<IconContainer>
						<Icon name="analytics" size={32}/>
					</IconContainer>
					<Title>Admin View</Title>
					<FlexGrow/>
					<Icon name="chevron-right" size={24}/>
				</Row>
			</Card>
		</TouchableOpacity>
		<TouchableOpacity onPress={() => signOut().then(() => router.replace('/'))}>
			<Card>
				<Row>
					<IconContainer>
						<Icon name="logout" size={32}/>
					</IconContainer>
					<Title>Exit Demo</Title>
					<FlexGrow/>
					<Icon name="chevron-right" size={24}/>
				</Row>
			</Card>
		</TouchableOpacity>
	</>;
});
