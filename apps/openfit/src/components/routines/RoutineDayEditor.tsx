import { Loader2, Trash2 } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { InlineField } from "@/components/routines/InlineField";
import { WeekdaySelector } from "@/components/routines/WeekdaySelector";
import { Button } from "@/components/ui/Button";
import { ConfirmDeletion } from "@/components/ui/ConfirmDeletion";
import { WorkoutList } from "@/components/workoutSet/WorkoutList";
import {
	useDeleteRoutineDay,
	useRoutineDay,
	useUnits,
	useUpdateRoutineDay,
} from "@/hooks";
import { focusOpener } from "@/lib/focus-opener";
import { toast } from "@/lib/toast";
import type { RoutineDay } from "@/lib/types";
import { ListView } from "@/lib/types";

/** One workout day: inline name, schedule toggles, deletion and its exercise groups. */
export function RoutineDayEditor({
	day,
	announce,
	onDeleted,
}: {
	day: RoutineDay;
	announce: (message: string) => void;
	/** Runs before the confirmation closes, so it can choose where focus returns. */
	onDeleted: (returnFocus: { current: HTMLElement | null }) => void;
}): ReactNode {
	const { data: routineDay } = useRoutineDay(day.id);
	const { data: units } = useUnits();
	const updateDay = useUpdateRoutineDay();
	const deleteDay = useDeleteRoutineDay();
	// The last schedule known to be saved: the routine's, or a save it hasn't refreshed to yet.
	const [savedWeekdays, setSavedWeekdays] = useState(day.weekdays);
	const [sourceWeekdays, setSourceWeekdays] = useState(day.weekdays);
	if (day.weekdays !== sourceWeekdays) {
		setSourceWeekdays(day.weekdays);
		setSavedWeekdays(day.weekdays);
	}
	// Choices still being saved, oldest first.
	const [savingWeekdays, setSavingWeekdays] = useState<number[][]>([]);
	// Changes are numbered so a late response can't replace a newer saved schedule.
	const changeCount = useRef(0);
	const newestSavedChange = useRef(0);
	const [isDeleting, setIsDeleting] = useState(false);
	const returnFocus = useRef<HTMLElement | null>(null);
	const changeWeekdays = (next: number[]) => {
		changeCount.current += 1;
		const change = changeCount.current;
		setSavingWeekdays((saving) => [...saving, next]);
		updateDay.mutateAsync({ id: day.id, weekdays: next }).then(
			() => {
				if (change > newestSavedChange.current) {
					newestSavedChange.current = change;
					setSavedWeekdays(next);
				}
				// A save also supersedes any older choice that hasn't settled.
				setSavingWeekdays((saving) => saving.slice(saving.indexOf(next) + 1));
				announce("Schedule updated.");
			},
			(error: unknown) => {
				setSavingWeekdays((saving) => saving.filter((item) => item !== next));
				toast.error({
					title: "Couldn't update the schedule",
					description: error instanceof Error ? error.message : undefined,
				});
			},
		);
	};
	return (
		<div className="grid gap-5">
			<div className="flex flex-wrap items-end gap-2">
				<InlineField
					label="Day name"
					required
					value={day.description}
					announce={announce}
					onCommit={(description) =>
						updateDay.mutateAsync({ id: day.id, description })
					}
					className="min-w-48 flex-1"
				/>
				<Button
					type="button"
					variant="ghost"
					className="text-destructive"
					aria-label={`Delete day: ${day.description}`}
					onClick={(event) => {
						focusOpener(event);
						returnFocus.current = null;
						setIsDeleting(true);
					}}
				>
					<Trash2 aria-hidden="true" />
					Delete day
				</Button>
			</div>
			<fieldset className="min-w-0">
				<legend className="mb-2 text-sm font-semibold">
					Schedule{" "}
					<span className="font-normal text-muted-foreground">(optional)</span>
				</legend>
				<WeekdaySelector
					selectedWeekdays={savingWeekdays.at(-1) ?? savedWeekdays}
					onChange={changeWeekdays}
				/>
			</fieldset>
			{routineDay && units ? (
				<WorkoutList
					view={ListView.EditTemplate}
					sessionOrDayId={day.id}
					setGroups={routineDay.setGroups}
					units={units}
				/>
			) : (
				<div className="flex justify-center py-12">
					<Loader2
						aria-label="Loading exercises"
						className="size-6 animate-spin text-muted-foreground"
					/>
				</div>
			)}
			<ConfirmDeletion
				open={isDeleting}
				onClose={() => setIsDeleting(false)}
				title={`Delete ${day.description}?`}
				description="This removes the day's exercises and sets from the routine. Logged workouts stay in Logs."
				action="Delete day"
				returnFocusRef={returnFocus}
				onConfirm={async () => {
					await deleteDay.mutateAsync(day.id);
					onDeleted(returnFocus);
				}}
			/>
		</div>
	);
}
