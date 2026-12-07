import dayjs from "dayjs";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const weekdayLabels = [
	{ short: "Sun", full: "Sunday", value: 0 },
	{ short: "Mon", full: "Monday", value: 1 },
	{ short: "Tue", full: "Tuesday", value: 2 },
	{ short: "Wed", full: "Wednesday", value: 3 },
	{ short: "Thu", full: "Thursday", value: 4 },
	{ short: "Fri", full: "Friday", value: 5 },
	{ short: "Sat", full: "Saturday", value: 6 },
];
export const WeekdaySelector = ({
	selectedWeekdays,
	onChange,
	disabled = false,
}: {
	selectedWeekdays: number[];
	onChange: (weekdays: number[]) => void;
	disabled?: boolean;
}): ReactNode => {
	const toggleWeekday = (weekday: number) => {
		if (disabled) {
			return;
		}
		const newWeekdays = selectedWeekdays.includes(weekday)
			? selectedWeekdays.filter((d) => d !== weekday)
			: [...selectedWeekdays, weekday].toSorted((a, b) => a - b);
		onChange(newWeekdays);
	};
	return (
		<div className="space-y-2">
			<div className="grid grid-cols-4 gap-1 min-[23rem]:grid-cols-7">
				{weekdayLabels.map((day) => {
					const selected = selectedWeekdays.includes(day.value);
					return (
						<button
							key={`weekday-${day.value}`}
							type="button"
							onClick={() => toggleWeekday(day.value)}
							disabled={disabled}
							aria-label={day.full}
							aria-pressed={selected}
							className={cn(
								"tempo-focus min-h-11 min-w-11 rounded-control border text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50",
								selected
									? "border-primary bg-primary text-primary-foreground"
									: "border-input bg-background text-foreground hover:not-disabled:bg-accent",
							)}
						>
							{day.short}
						</button>
					);
				})}
			</div>

			{/* Selected days summary */}
			{selectedWeekdays.length > 0 && (
				<p className="text-xs text-muted-foreground pt-1">
					Selected:{" "}
					<span className="text-foreground">
						{selectedWeekdays
							.map((d) => dayjs().day(d).format("dddd"))
							.join(", ")}
					</span>
				</p>
			)}
		</div>
	);
};

export default WeekdaySelector;
