import { format } from "date-fns";
import { Calendar as CalendarIcon } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Calendar } from "@/components/ui/Calendar";
import { Input } from "@/components/ui/Input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/Popover";
import { cn } from "@/lib/utils";

type DateTimePickerProps = {
	value?: Date | undefined;
	onChange?: (date: Date | undefined) => void;
	label?: string;
	disabled?: boolean;
	className?: string;
};
type TimeInputProps = {
	value: string;
	onChange: (time: string) => void;
	disabled?: boolean | undefined;
};
// A time input that reports only complete times
function TimeInput({ value, onChange, disabled }: TimeInputProps) {
	// The time that was showing when the input became incomplete. Writing it back
	// would drop the keys typed so far, such as the "0" of "01".
	const [incompleteOver, setIncompleteOver] = React.useState<string>();
	const inputRef = React.useRef<HTMLInputElement>(null);
	// The popover wraps Shift+Tab to its end while its first tabbable element has
	// focus, and the input has it in every segment. So this guard comes first, and
	// Shift+Tab reaches it only from the hour.
	const handleGuardFocus = (e: React.FocusEvent<HTMLSpanElement>) => {
		if (e.relatedTarget !== inputRef.current) {
			// The popover opened, or Tab wrapped round from its end
			inputRef.current?.focus();
			return;
		}
		const buttons = e.currentTarget
			.closest('[role="dialog"]')
			?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
		Array.from(buttons ?? [])
			.filter((button) => button.tabIndex >= 0)
			.at(-1)
			?.focus();
	};
	return (
		<>
			{!disabled && (
				// biome-ignore lint/a11y/noNoninteractiveTabindex: focus guard, which passes focus straight on
				// biome-ignore lint/a11y/noStaticElementInteractions: it only handles that focus
				<span tabIndex={0} className="sr-only" onFocus={handleGuardFocus} />
			)}
			<Input
				ref={inputRef}
				type="time"
				value={incompleteOver === value ? "" : value}
				onChange={(e) => {
					const time = e.target.value;
					setIncompleteOver(time ? undefined : value);
					if (time) onChange(time);
				}}
				onBlur={() => setIncompleteOver(undefined)}
				disabled={disabled}
			/>
		</>
	);
}
export function DateTimePicker({
	value,
	onChange,
	label,
	disabled,
	className,
}: DateTimePickerProps) {
	// The time to show, and to give the next date, while there is no value
	const [timeWithoutDate, setTimeWithoutDate] = React.useState("00:00");
	const timeValue = value ? format(value, "HH:mm") : timeWithoutDate;
	const handleDateSelect = (selectedDate: Date | undefined) => {
		if (!selectedDate) {
			setTimeWithoutDate(timeValue);
			onChange?.(undefined);
			return;
		}
		const [hours, minutes] = timeValue.split(":").map(Number);
		selectedDate.setHours(hours, minutes, 0, 0);
		onChange?.(selectedDate);
	};
	const handleTimeChange = (time: string) => {
		if (!value) {
			setTimeWithoutDate(time);
			return;
		}
		const [hours, minutes] = time.split(":").map(Number);
		const newDate = new Date(value);
		newDate.setHours(hours, minutes, 0, 0);
		onChange?.(newDate);
	};
	return (
		<div className={cn("flex flex-col gap-2", className)}>
			{/* biome-ignore lint/a11y/noLabelWithoutControl: Custom date picker uses a popover button rather than a native input */}
			{label && <label className="text-sm font-medium">{label}</label>}
			<Popover>
				<PopoverTrigger asChild>
					<Button
						type="button"
						variant="outline"
						disabled={disabled}
						className={cn(
							"w-full justify-start text-left font-normal",
							!value && "text-muted-foreground",
						)}
					>
						<CalendarIcon className="mr-2 h-4 w-4 shrink-0" />
						<span className="truncate">
							{value ? format(value, "MMM d, h:mm a") : "Pick a date"}
						</span>
					</Button>
				</PopoverTrigger>
				<PopoverContent className="w-auto p-0" align="start">
					<div className="border-b p-3">
						<TimeInput
							value={timeValue}
							onChange={handleTimeChange}
							disabled={disabled}
						/>
					</div>
					<Calendar
						mode="single"
						selected={value}
						onSelect={handleDateSelect}
					/>
				</PopoverContent>
			</Popover>
		</div>
	);
}

export default DateTimePicker;
