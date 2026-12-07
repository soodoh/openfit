const weekdayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A day's weekdays as short names in week order, or Unscheduled. */
export function formatSchedule(weekdays: readonly number[]): string {
	if (weekdays.length === 0) return "Unscheduled";
	return weekdays
		.toSorted((a, b) => a - b)
		.map((weekday) => weekdayNames[weekday])
		.join(" · ");
}
