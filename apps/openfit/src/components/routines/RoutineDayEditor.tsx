import { Loader2, Trash2 } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { InlineField } from "@/components/routines/InlineField";
import { WeekdaySelector } from "@/components/routines/WeekdaySelector";
import { Button } from "@/components/ui/Button";
import { ConfirmDeletion } from "@/components/ui/ConfirmDeletion";
import { RetryFeedback } from "@/components/ui/RetryFeedback";
import { WorkoutList } from "@/components/workoutSet/WorkoutList";
import {
	useDeleteRoutineDay,
	useRoutineDay,
	useUnits,
	useUpdateRoutineDay,
} from "@/hooks";
import { hasFailedWithoutData, useInlineRetry } from "@/hooks/use-inline-retry";
import { useOverlappingSaves } from "@/hooks/use-overlapping-saves";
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
	day: Pick<RoutineDay, "id" | "description" | "weekdays">;
	announce: (message: string) => void;
	/** Runs before the confirmation closes, so it can choose where focus returns. */
	onDeleted: (returnFocus: { current: HTMLElement | null }) => void;
}): ReactNode {
	const dayQuery = useRoutineDay(day.id);
	const unitsQuery = useUnits();
	const routineDay = dayQuery.data;
	const units = unitsQuery.data;
	// The exercises need both, so one error and Retry stand for either request
	const queries = [dayQuery, unitsQuery];
	const nameRef = useRef<HTMLInputElement>(null);
	const exercisesRetry = useInlineRetry({
		failed: queries.some(hasFailedWithoutData),
		ready: Boolean(routineDay && units),
		// A request still on its first load doesn't hold back the other's retry
		isFetching: queries.some(
			(query) => hasFailedWithoutData(query) && query.isFetching,
		),
		refetch: async () => {
			const results = await Promise.all(
				queries
					.filter((query) => query.data === undefined)
					.map((query) => query.refetch()),
			);
			return { isSuccess: results.every((result) => result.isSuccess) };
		},
		focusRef: nameRef,
	});
	const updateDay = useUpdateRoutineDay();
	const deleteDay = useDeleteRoutineDay();
	const { latest: weekdays, submit: changeWeekdays } = useOverlappingSaves({
		source: day.weekdays,
		save: (next) => updateDay.mutateAsync({ id: day.id, weekdays: next }),
		onSaved: () => announce("Schedule updated."),
		onError: (error) =>
			toast.error({
				title: "Couldn't update the schedule",
				description: error instanceof Error ? error.message : undefined,
			}),
	});
	const [isDeleting, setIsDeleting] = useState(false);
	const returnFocus = useRef<HTMLElement | null>(null);
	return (
		<div className="grid gap-5">
			<div className="flex flex-wrap items-end gap-2">
				<InlineField
					ref={nameRef}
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
					selectedWeekdays={weekdays}
					onChange={changeWeekdays}
				/>
			</fieldset>
			<RetryFeedback
				state={exercisesRetry}
				errorText="Could not load the day's exercises."
				loadingText="Loading exercises…"
				label="Retry loading exercises"
			/>
			{routineDay && units ? (
				<WorkoutList
					view={ListView.EditTemplate}
					sessionOrDayId={day.id}
					setGroups={routineDay.setGroups}
					units={units}
				/>
			) : exercisesRetry.failed || exercisesRetry.retrying ? null : (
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
