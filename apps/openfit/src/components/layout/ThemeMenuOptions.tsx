import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import {
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";

const system = { value: "system", label: "System", icon: Monitor } as const;
const options = [
	{ value: "light", label: "Light", icon: Sun },
	{ value: "dark", label: "Dark", icon: Moon },
	system,
] as const;

type ThemePreference = (typeof options)[number]["value"];

export function getThemeOption(theme: string | undefined) {
	return options.find(({ value }) => value === theme) ?? system;
}

export function ThemeMenuOptions({
	onSelect,
	disabled = false,
}: {
	onSelect?: (theme: ThemePreference) => void;
	disabled?: boolean;
}) {
	const { theme, setTheme } = useTheme();
	return (
		<DropdownMenuRadioGroup
			aria-label="Theme"
			value={getThemeOption(theme).value}
			onValueChange={(value) => {
				const option = getThemeOption(value);
				setTheme(option.value);
				onSelect?.(option.value);
			}}
		>
			{options.map(({ value, label, icon: Icon }) => (
				<DropdownMenuRadioItem key={value} value={value} disabled={disabled}>
					<Icon aria-hidden="true" />
					{label}
				</DropdownMenuRadioItem>
			))}
		</DropdownMenuRadioGroup>
	);
}
