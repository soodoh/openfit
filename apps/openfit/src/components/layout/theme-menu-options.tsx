import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import {
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";

const options = [
	{ value: "light", label: "Light", icon: Sun },
	{ value: "dark", label: "Dark", icon: Moon },
	{ value: "system", label: "System", icon: Monitor },
] as const;

export type ThemePreference = (typeof options)[number]["value"];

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
			value={theme ?? "system"}
			onValueChange={(value) => {
				const option = options.find((option) => option.value === value);
				if (!option) return;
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
