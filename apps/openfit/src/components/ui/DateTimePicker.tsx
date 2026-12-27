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
	const handleTimeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		// The input reports "" while the time is incomplete
		if (!e.target.value) return;
		if (!value) {
			setTimeWithoutDate(e.target.value);
			return;
		}
		const [hours, minutes] = e.target.value.split(":").map(Number);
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
						<Input
							type="time"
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
