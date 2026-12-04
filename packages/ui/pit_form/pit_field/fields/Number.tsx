import {BasicInput} from "../../../components/BasicInput";
import {Subtitle} from "../../../styles/Text";

interface NumberFieldProps {
	value: string;
	onChange: (value: string) => void;
	title: string;
	description?: string;
}

export const NumberField = ({value, onChange, title, description}: NumberFieldProps) => {
	return (
		<>
			<Subtitle>{title}</Subtitle>
			<BasicInput accessibilityLabel={title} value={value} onChangeText={onChange} label={description} keyboardType="numeric" selectTextOnFocus />
		</>
	);
};
