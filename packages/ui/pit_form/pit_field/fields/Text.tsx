import {BasicInput} from "../../../components/BasicInput";
import {Subtitle} from "../../../styles/Text";

interface TextFieldProps {
	value: string;
	onChange: (value: string) => void;
	title: string;
	description?: string;
}

export const TextField = ({value, onChange, title, description}: TextFieldProps) => {
	return (
		<>
			<Subtitle>{title}</Subtitle>
			<BasicInput accessibilityLabel={title} value={value} onChangeText={onChange} label={description} multiline={true} numberOfLines={4} />
		</>
	);
};
