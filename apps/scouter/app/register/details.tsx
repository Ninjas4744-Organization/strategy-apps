import {useEffect, useState} from "react";
import {BeautifulButton, FormGroup, showSnackbar, Subtitle, TextInput, Title} from "@ninjas-strategy/ui";
import {useLocalSearchParams} from "expo-router";
import styled from "styled-components/native";
import {updateProfile} from "firebase/auth";
import {db} from "@/lib/firebase/firestore";
import {doc, setDoc} from "firebase/firestore";
import {z, ZodError} from "zod";
import userStore from "@/lib/stores/userStore";
import {UserType} from "@/lib/interfaces/UserType";
import {observer} from "mobx-react-lite";
import {KeyboardAwareScrollView} from "react-native-keyboard-controller";

const userSchema = z
	.object({
		email: z.string().email({message: "Invalid email address"}),
		password: z
			.string()
			.min(8, {message: "Password must be at least 8 characters long"})
			.regex(/[A-Z]/, {message: "Password must contain at least one uppercase letter"})
			.regex(/[a-z]/, {message: "Password must contain at least one lowercase letter"})
			.regex(/[0-9]/, {message: "Password must contain at least one number"})
			.regex(/[^A-Za-z0-9]/, {message: "Password must contain at least one special character"}),
		confirmPassword: z.string(),
	})
	.refine((data) => data.password === data.confirmPassword, {
		message: "Passwords do not match",
		path: ["confirmPassword"],
	});

const Container = styled.View`
	flex: 1;
	padding: 24px;
`;

export default observer(function RegistrationDetailsPage() {
	const {teamNumber, userType} = useLocalSearchParams();

	const [name, setName] = useState("");
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [loading, setLoading] = useState(false);

	const {signUp, setRegistering} = userStore;
	useEffect(() => () => setRegistering(false), [setRegistering]);

	const handleRegister = async () => {
		try {
			if (loading) return;
			setLoading(true);
			const team = Number(teamNumber);
			if (!name.trim() || !Number.isInteger(team) || team <= 0 || team > 20000 ||
				(userType !== UserType.SCOUTER && userType !== UserType.TEAM_ADMIN)) {
				showSnackbar('Invalid registration details. Return to the registration code screen.');
				return;
			}
			userSchema.parse({email, password, confirmPassword});

			setRegistering(true);
			// If a previous attempt created Auth but the profile write failed, retry that write.
			const existing = userStore.user;
			if (existing && existing.email !== email.trim()) {
				showSnackbar('Use the same email to finish this registration.');
				return;
			}
			const user = existing?.email === email.trim() ? existing : (await signUp(email.trim(), password)).user;
			await updateProfile(user, {displayName: name.trim()});

			await setDoc(doc(db, "users", user.uid), {
				name: name.trim(),
				team,
				type: userType,
			});

			setRegistering(false);
			showSnackbar("Welcome to Team " + teamNumber + "!");
		} catch (err: unknown) {
			if (err instanceof ZodError) {
				showSnackbar(err.errors[0].message);
			} else if (err instanceof Error) {
				console.error(err);
				showSnackbar(err.message || "Failed to register");
			} else {
				console.error(err);
				showSnackbar("Failed to register");
			}
		} finally {
			setLoading(false);
		}
	};

	return (
		<KeyboardAwareScrollView>
			<Container>
				<FormGroup>
					<Title>Register</Title>
					<Subtitle>
						Team {teamNumber} ({userType})
					</Subtitle>

					<TextInput label="Full Name" value={name} onChangeText={setName}/>

					<TextInput
						label="Email"
						value={email}
						onChangeText={setEmail}
						keyboardType="email-address"
						autoCapitalize="none"/>

					<TextInput
						label="Password"
						value={password}
						onChangeText={setPassword}
						secureTextEntry/>

					<TextInput
						label="Confirm Password"
						value={confirmPassword}
						onChangeText={setConfirmPassword}
						secureTextEntry/>
				</FormGroup>

				{name && email && password && confirmPassword && !loading && (
					<BeautifulButton
						onPress={handleRegister}
						label="Register"
						icon="person-add"/>
				)}
			</Container>
		</KeyboardAwareScrollView>
	);
});
