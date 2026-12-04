import {useEffect, useState} from "react";
import {observer} from "mobx-react-lite";
import {BeautifulButton, CardSurface, Subtitle, Title} from "@ninjas-strategy/ui";
import {prepareOfflineStorage, usePwaStatus} from "../pwa.web";
import userStore from "../stores/userStore";
import {hasOfflineEventData} from "../firebase/scoutingCache";

export const PwaReadiness = observer(function PwaReadiness({eventId}: {eventId?: string}) {
	const pwa = usePwaStatus();
	const uid = userStore.user?.uid;
	const profile = userStore.userData;
	const isDemo = userStore.user?.isAnonymous === true;
	const [eventReady, setEventReady] = useState(false);
	const [expanded, setExpanded] = useState(false);
	useEffect(() => {
		let alive = true;
		setEventReady(false);
		if (!eventId || !uid || !profile) return;
		const check = () => {
			void hasOfflineEventData(uid, profile, eventId).then(ready => {
				if (alive) setEventReady(ready);
			});
		};
		check();
		const interval = setInterval(check, 1000);
		return () => {
			alive = false; clearInterval(interval);
		};
	}, [uid, profile, eventId]);

	if (pwa.status === 'unavailable' && __DEV__) return null;
	const ready = pwa.status === 'ready' && (!eventId || eventReady || isDemo);
	const headline = ready
		? eventId && !isDemo ? "Ready for offline scouting" : "Offline app ready"
		: pwa.status === 'ready' ? "Preparing event for offline scouting"
			: pwa.status === 'preparing' ? "Downloading offline app"
				: pwa.status === 'unavailable' ? "Offline app unavailable" : "Offline app not ready";
	const standalone = typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches ||
		(navigator as Navigator & {standalone?: boolean}).standalone === true);
	return <CardSurface style={{marginHorizontal: 16, marginTop: 12, marginBottom: 4, padding: 12, gap: 4}}>
		<Title style={{fontSize: 16}}>{headline}{!pwa.online ? " · Offline" : ""}</Title>
		<Subtitle>{ready ? (isDemo ? "Demo reports are not uploaded." : eventId ? "App and event data saved. Reports sync when connected." : "Open your competition event once while online.") :
			pwa.status === 'ready' ? "Stay connected until your event and schedule are saved." : "Open this app online before scouting, at its secure website address."}</Subtitle>
		{pwa.updateWaiting && <Subtitle>An update is downloaded. Finish your report, then close all Scouter windows and reopen to update.</Subtitle>}
		{!eventId && !standalone && <Subtitle>Install from Safari’s Add to Home Screen or Chrome’s Install app menu. Sign in inside the installed app.</Subtitle>}
		{!eventId && <BeautifulButton label={expanded ? "Hide offline details" : "Offline storage details"} icon="info-outline" onPress={() => setExpanded(!expanded)} />}
		{(!ready || expanded) && pwa.status !== 'unavailable' && <>
			{expanded && <Subtitle>{pwa.persistent === true ? "Browser granted persistent storage." : "Browser storage may be removed. Do not clear site data; export or sync pending reports regularly."}</Subtitle>}
			<BeautifulButton label="Prepare offline storage" icon="cloud-download" onPress={() => {
				void prepareOfflineStorage();
			}} />
		</>}
	</CardSurface>;
});
