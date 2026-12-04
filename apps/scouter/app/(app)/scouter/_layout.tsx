import {Stack, Redirect} from 'expo-router';
import {observer} from "mobx-react-lite";
import {Loading, StackWrapper, useThemeBundle} from "@ninjas-strategy/ui";
import {useEffect} from "react";
import eventsStore from "@/lib/stores/eventsStore";
import userStore from "@/lib/stores/userStore";

export default observer(function ScouterLayout() {
	const {isLoading, subscribe, unsubscribe} = eventsStore;
	const {user, userData, isDemo, isAdmin, isProfileLoading} = userStore;
	const {appTheme} = useThemeBundle();

	useEffect(() => {
		subscribe();
		return () => unsubscribe();
	}, [subscribe, unsubscribe, user?.uid, isDemo, userData?.type, userData?.team]);

	if (!isDemo && (isProfileLoading || !userData))
		return <Loading />;

	if (isAdmin && !isDemo) {
		return <Redirect href="/(app)/admin" />;
	}

	if (isLoading)
		return <Loading />;

	return (
		<StackWrapper>
			<Stack
				screenOptions={{
					headerStyle: {backgroundColor: appTheme.surface},
					headerTintColor: appTheme.text,
					headerTitleStyle: {color: appTheme.text},
					contentStyle: {backgroundColor: 'transparent'},
				}}>
				<Stack.Screen name="[eventId]" options={{headerShown: false}} />
			</Stack>
		</StackWrapper>
	);
});
