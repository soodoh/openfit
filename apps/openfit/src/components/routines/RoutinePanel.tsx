import { useNavigate } from "@tanstack/react-router";
import { Loader2, Play } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { RoutineBuilder } from "@/components/routines/RoutineBuilder";
import { Button } from "@/components/ui/Button";
import { useCreateSession } from "@/hooks";
import { focusOpener } from "@/lib/focus-opener";
import { formatSchedule } from "@/lib/routine-schedule";
import { toast } from "@/lib/toast";
import type { RoutineWithDays } from "@/lib/types";

/** A library entry: start one named day, or open the builder separately. */
export function RoutinePanel({
	routine,
	activeWorkoutNoteId,
	onDeleted,
}: {
	routine: RoutineWithDays;
	/** Describes why Start is unavailable while another workout is running. */
	activeWorkoutNoteId?: string;
	/** Moves focus somewhere useful once this panel's builder trigger is gone. */
	onDeleted?: () => void;
}): ReactNode {
	const navigate = useNavigate();
	const createSession = useCreateSession();
	const [startingDayId, setStartingDayId] = useState<string>();
	const [isBuilding, setIsBuilding] = useState(false);
	const titleId = useId();
	const days = routine.routineDays;
	const buildLabel = days.length > 0 ? "Build routine" : "Set up routine";
	const start = async (dayId: string) => {
		if (activeWorkoutNoteId || startingDayId) return;
		setStartingDayId(dayId);
		try {
			const session = await createSession.mutateAsync({ templateId: dayId });
			if (session?.id) {
				void navigate({
					to: "/workout",
					state: { workoutOrigin: "/routines" },
				});
			}
		} catch (error) {
			toast.error({
				title: "Couldn't start the workout",
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			setStartingDayId(undefined);
		}
	};
	return (
		<article
			aria-labelledby={titleId}
			className="overflow-clip rounded-card border bg-card shadow-xs"
		>
			<header className="flex flex-wrap items-start justify-between gap-3 p-4">
				<div className="min-w-0 flex-1 basis-56">
					<h2
						id={titleId}
						className="text-lg font-semibold text-foreground wrap-break-word"
					>
						{routine.name}
					</h2>
					{routine.description && (
						<p className="mt-1 text-sm text-muted-foreground line-clamp-2">
							{routine.description}
						</p>
					)}
					<p className="mt-1 text-xs text-muted-foreground tempo-numeric">
						{days.length} {days.length === 1 ? "day" : "days"}
					</p>
				</div>
				<Button
					type="button"
					variant="outline"
					size="sm"
					aria-label={`${buildLabel}: ${routine.name}`}
					onClick={(event) => {
						focusOpener(event);
						setIsBuilding(true);
					}}
				>
					{buildLabel}
				</Button>
			</header>
			{days.length > 0 ? (
				<ol aria-label={`${routine.name} workout days`}>
					{days.map((day, index) => (
						<li
							key={day.id}
							className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t bg-muted/50 px-4 py-2"
						>
							<div className="min-w-0">
								<p className="text-sm font-medium text-foreground wrap-break-word">
									<span className="tempo-numeric">{index + 1}.</span>{" "}
									{day.description}
								</p>
								<p className="text-xs text-muted-foreground">
									{formatSchedule(day.weekdays)}
								</p>
							</div>
							<Button
								type="button"
								size="sm"
								disabled={
									Boolean(activeWorkoutNoteId) || Boolean(startingDayId)
								}
								aria-label={`Start ${day.description}`}
								aria-describedby={activeWorkoutNoteId}
								onClick={() => void start(day.id)}
								className="min-w-17"
							>
								{startingDayId === day.id ? (
									<Loader2 aria-hidden="true" className="animate-spin" />
								) : (
									<Play aria-hidden="true" />
								)}
								Start
							</Button>
						</li>
					))}
				</ol>
			) : (
				<p className="border-t bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
					No workout days yet
				</p>
			)}
			<RoutineBuilder
				open={isBuilding}
				onClose={() => setIsBuilding(false)}
				routine={routine}
				onDeleted={onDeleted}
			/>
		</article>
	);
}

export default RoutinePanel;
