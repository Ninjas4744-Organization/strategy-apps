import {useNavigation} from "expo-router";
import {usePreventRemove} from "expo-router/react-navigation";
import {Alert, Platform} from "react-native";

export function usePreventDraftLoss(enabled: boolean, hasDraft: () => boolean, discard: () => void, isSaving: () => boolean, saveDraft?: () => Promise<boolean>) {
	const navigation = useNavigation();
	usePreventRemove(enabled, ({data}) => {
		if (isSaving()) return;
		if (!hasDraft()) {
			navigation.dispatch(data.action);
			return;
		}
		const leave = () => {
			discard();
			navigation.dispatch(data.action);
		};
		if (Platform.OS === 'web') {
			if (globalThis.confirm('Discard this unsaved scouting report?')) leave();
		} else {
			Alert.alert(saveDraft ? 'Leave this match?' : 'Discard scouting report?',
				saveDraft ? 'You can resume the saved match later.' : 'Your unsaved changes will be lost.', [
					{text: 'Keep scouting', style: 'cancel'},
					...(saveDraft ? [{text: 'Save & exit', onPress: () => {
						void saveDraft().then(saved => {
							if (saved) navigation.dispatch(data.action); 
						});
					}}] : []),
					{text: 'Discard', style: 'destructive', onPress: leave},
				]);
		}
	});
}
