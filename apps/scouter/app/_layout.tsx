import {Stack} from 'expo-router';
import {observer} from "mobx-react-lite";
import {useEffect} from "react";
import {Platform} from "react-native";
import {OfflineQueue} from "@/lib/OfflineQueue";
import {startPwa} from "@/lib/pwa";
import {StatusBar} from "expo-status-bar";
import {AppThemeProvider, Loading, Snackbar, StackWrapper, useThemeBundle} from "@ninjas-strategy/ui";
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import 'react-native-reanimated';
import userStore from "@/lib/stores/userStore";
import {UserType} from "@/lib/interfaces/UserType";
import {KeyboardProvider} from "react-native-keyboard-controller";
import {AppDialog} from "@ninjas-strategy/ui/components/AppDialog";
import {Updater} from "@/lib/components/Updater";
import * as SplashScreen from 'expo-splash-screen';
import {SafeAreaProvider} from "react-native-safe-area-context";
import {useTheme} from 'expo-router';

if (!__DEV__) {
	SplashScreen.setOptions({
		duration: 1000,
		fade: true,
	});
}

const queryClient = new QueryClient();

type RegisterDetailsRouteParams = {
	userType?: UserType;
	teamNumber?: string | number;
};

export default observer(function Root() {
	const {appTheme} = useThemeBundle();
	const theme = useTheme();

	useEffect(() => {
		startPwa();
		return OfflineQueue.listenForConnectivityAndResend();
	}, []);

	useEffect(() => {
		theme.colors.background = 'transparent';
	}, [theme.colors]);

	return (
		<SafeAreaProvider>
			<KeyboardProvider>
				<QueryClientProvider client={queryClient}>
					<AppThemeProvider theme={appTheme}>
						<RootNavigator/>
						<AppDialog/>
						<Snackbar/>
						{!__DEV__ && Platform.OS !== "web" && <Updater/>}
					</AppThemeProvider>
				</QueryClientProvider>
			</KeyboardProvider>
		</SafeAreaProvider>
	);
});

const RootNavigator = observer(function () {
	const {isConnected, isLoading, isRegistering} = userStore;
	const {appTheme, mode} = useThemeBundle();

	if (isLoading) return <Loading />;

	return (
		<>
			<StackWrapper>
				<Stack
					screenOptions={{
						headerStyle: {backgroundColor: appTheme.surface},
						headerTintColor: appTheme.text,
						headerTitleStyle: {color: appTheme.text},
						contentStyle: {
							backgroundColor: 'transparent',
						},
					}}>
					<Stack.Protected guard={!isConnected || isRegistering}>
						<Stack.Screen name="index" options={{headerShown: false}}/>
						<Stack.Screen name="register/enter-code" options={{headerTitle: 'Register', headerBackButtonDisplayMode: 'minimal'}}/>
						<Stack.Screen
							name="register/details"
							options={({route}) => {
								const params = (route.params ?? {}) as RegisterDetailsRouteParams;

								return {
									headerTitle: `Register as ${params.userType === UserType.SCOUTER ? 'scout' : 'admin'} for team ${params.teamNumber ?? ''}`,
								};
							}}/>
					</Stack.Protected>
					<Stack.Protected guard={isConnected && !isRegistering}>
						<Stack.Screen name="(app)" options={{gestureEnabled: false, headerShown: false}}/>
					</Stack.Protected>
				</Stack>
			</StackWrapper>
			<StatusBar style={mode === "dark" ? "light" : "dark"} />
		</>
	);
});
