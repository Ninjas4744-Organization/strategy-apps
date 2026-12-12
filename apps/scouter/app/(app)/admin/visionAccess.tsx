import {useEffect, useState} from 'react';
import {ScrollView, Pressable} from 'react-native';
import {Redirect, Stack} from 'expo-router';
import {observer} from 'mobx-react-lite';
import {Card, CardTitle, Subtitle, TextInput} from '@ninjas-strategy/ui';
import userStore from '@/lib/stores/userStore';
import {visionRequest} from '@/lib/vision/service';

type Reader = {uid: string; approved_at: string; approved_by: string};
export default observer(function VisionAccess() {
	const [readers, setReaders] = useState<Reader[]>([]);
	const [uid, setUid] = useState('');
	const [error, setError] = useState('');
	const [busy, setBusy] = useState(false);
	const permitted = userStore.isAppAdmin && !userStore.isDemo;
	const refresh = async () => {
		try {
			setReaders(await (await visionRequest('/v1/admin/readers')).json() as Reader[]);
			setError('');
		} catch (reason) {
			setError(reason instanceof Error ? reason.message : 'Unable to load approved users.');
		}
	};
	useEffect(() => {
		if (permitted) void refresh();
	}, [permitted]);
	if (!permitted) return <Redirect href="/admin" />;
	const change = async (userId: string, approved: boolean) => {
		if (!userId.trim() || busy) return;
		setBusy(true);
		try {
			await visionRequest(`/v1/admin/readers/${encodeURIComponent(userId.trim())}`, {method: approved ? 'PUT' : 'DELETE'});
			setUid('');
			await refresh();
		} catch (reason) {
			setError(reason instanceof Error ? reason.message : 'Access update failed.');
		} finally {
			setBusy(false);
		}
	};
	return <ScrollView contentContainerStyle={{padding: 16, gap: 12}}>
		<Stack.Screen options={{title: 'Video analysis access'}} />
		<Card>
			<CardTitle>Approved video analysis users</CardTitle>
			<Subtitle>Approve individual strategy staff and team administrators. Team registration alone does not grant access.</Subtitle>
			<Subtitle selectable>Your user ID: {userStore.user?.uid}</Subtitle>
			<TextInput label="User ID to approve" value={uid} onChangeText={setUid} autoCapitalize="none" />
			<Pressable disabled={busy || !uid.trim()} accessibilityRole="button" onPress={() => {
				void change(uid, true);
			}}>
				<Subtitle>{busy ? 'Saving…' : 'Approve access'}</Subtitle>
			</Pressable>
			{!!error && <Subtitle>{error}</Subtitle>}
		</Card>
		{readers.map(reader => <Card key={reader.uid}>
			<Subtitle selectable>{reader.uid}</Subtitle>
			<Subtitle>Approved {new Date(reader.approved_at).toLocaleDateString()}</Subtitle>
			<Pressable disabled={busy} accessibilityRole="button" onPress={() => {
				void change(reader.uid, false);
			}}><Subtitle>Revoke access</Subtitle></Pressable>
		</Card>)}
	</ScrollView>;
});
