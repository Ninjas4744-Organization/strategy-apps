import {Redirect, Stack} from 'expo-router';
import {BeautifulButton, CardSurface, Loading, StackWrapper, Subtitle, Title} from "@ninjas-strategy/ui";
import {observer} from "mobx-react-lite";
import {useEffect} from "react";
import userStore from "@/lib/stores/userStore";
import {NotificationTokenRegistrar} from "@/lib/components/NotificationTokenRegistrar";

export default observer(function AppLayout() {
	const {subscribe, unsubscribe, user, isDemo, isLoading, isProfileLoading, userData, signOut} = userStore;

	useEffect(() => {
		subscribe();
		return () => unsubscribe();
	}, [subscribe, unsubscribe, user?.uid]);

	if (isLoading) {
		return <Loading />;
	}

	if (!user && !isDemo) {
		return <Redirect href="/" />;
	}

	if (!isDemo && !userData) {
		if (isProfileLoading) return <Loading />;
		return <StackWrapper>
			<CardSurface style={{margin: 16, padding: 20, gap: 12}}>
				<Title>Profile unavailable</Title>
				<Subtitle>Connect to the internet and retry. If this is a new account, ask your team admin to finish registration.</Subtitle>
				<BeautifulButton label="Retry profile" icon="refresh" onPress={subscribe} />
				<BeautifulButton label="Sign out" icon="logout" onPress={() => {
					void signOut();
				}} />
			</CardSurface>
		</StackWrapper>;
	}

	return (
		<StackWrapper>
			{!isDemo && <NotificationTokenRegistrar />}
			<Stack
				screenOptions={{
					headerShown: false,
					contentStyle: {backgroundColor: 'transparent'},
				}}>
				<Stack.Screen name="index" options={{gestureEnabled: false}} />
				<Stack.Screen name="admin" options={{gestureEnabled: isDemo}} />
				<Stack.Screen name="scouter" options={{gestureEnabled: isDemo}} />
				<Stack.Screen name="demo" options={{gestureEnabled: false}} />
			</Stack>
		</StackWrapper>
	);
});
