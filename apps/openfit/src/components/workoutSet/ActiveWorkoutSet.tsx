import { Check, Circle } from "lucide-react";
import { type ReactNode, useId } from "react";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Input } from "@/components/ui/Input";
import {
	formatSetText,
	isExternalLoad,
	weightLabel,
} from "@/lib/exercise-metrics";
import type { LastPerformanceSetDto, WorkoutSet } from "@/lib/types";
import {
	isDefaultRepetitionUnit,
	isTimeRepetitionUnit,
	REPETITION_UNIT,
} from "@/lib/units";
import type { SetLogger } from "./use-set-logger";
import { WorkoutTimer } from "./WorkoutTimer";

export function ActiveWorkoutSet({
	set,
	label,
	context,
	next,
	previous,
	details,
	reorder,
	logger,
}: {
	set: WorkoutSet;
	label: string;
	context: string;
	next: boolean;
	previous?: LastPerformanceSetDto;
	details: ReactNode;
	reorder?: ReactNode;
	logger: SetLogger;
}) {
	const id = useId();
	const { saving, problem, entries } = logger;
	const weightUnit = set.weightUnit.name;
	const loadType = set.exercise?.loadType;
	// A longer label can wrap, so both fields then sit at the bottom of the row.
	const fieldAlignment = isExternalLoad(loadType) ? "" : "self-end";
	const repUnit = set.repetitionUnit.name;
	const timed = isTimeRepetitionUnit(repUnit);
	const targetLabel = timed
		? `Time (${repUnit.toLowerCase()})`
		: isDefaultRepetitionUnit(repUnit)
			? "Reps"
			: `Reps (${repUnit})`;
	const actionLabel = saving
		? "Saving…"
		: set.completed
			? "Logged"
			: timed
				? "Complete"
				: "Log";
	const actionName = `${actionLabel}${set.completed && !saving ? ": unmark" : ""} ${context}`;
	const problems = {
		weight: "Enter a valid weight, including 0.",
		reps: `Enter ${timed ? `time in ${repUnit.toLowerCase()}` : "reps"} as a whole number, including 0.`,
		timer: "That time is too long for the set timer. Enter a shorter time.",
		log: "Set wasn’t saved. Try logging it again.",
		unlog: "Couldn’t unmark this set. Try again.",
	};
	const error = problem && problems[problem];
	const repsRefused = problem === "reps" || problem === "timer";

	return (
		<fieldset
			aria-label={context}
			className="workout-ledger-row w-full min-w-0 items-center gap-x-3 gap-y-2 px-3 py-3"
		>
			<div className="workout-set-name flex min-w-0 flex-wrap items-center gap-x-2 text-sm font-semibold">
				{reorder}
				<span className="min-w-0 wrap-break-word">{label}</span>
				<span
					aria-hidden={!next || undefined}
					className={`min-w-10 rounded-full bg-active-bg px-2 py-0.5 text-center text-xs text-active-fg ${next ? "" : "invisible"}`}
				>
					{next ? "Next" : "\u00a0"}
				</span>
			</div>
			<label
				htmlFor={`${id}-weight`}
				className={`workout-set-weight min-w-0 space-y-1 text-xs text-muted-foreground ${fieldAlignment}`}
			>
				<span>
					{weightLabel(loadType)} ({weightUnit})
				</span>
				<Input
					type="text"
					id={`${id}-weight`}
					inputMode="decimal"
					value={entries.weight}
					readOnly={logger.readOnly}
					aria-invalid={problem === "weight" || undefined}
					aria-describedby={problem === "weight" ? id : undefined}
					className="tempo-numeric px-2 text-right read-only:bg-muted/40 @3xl:px-3"
					onChange={(event) => logger.setEntry("weight", event.target.value)}
				/>
			</label>
			<label
				htmlFor={`${id}-reps`}
				className={`workout-set-reps min-w-0 space-y-1 text-xs text-muted-foreground ${fieldAlignment}`}
			>
				<span>{targetLabel}</span>
				<Input
					type="text"
					id={`${id}-reps`}
					inputMode="numeric"
					value={entries.reps}
					readOnly={logger.readOnly}
					aria-invalid={repsRefused || undefined}
					aria-describedby={repsRefused ? id : undefined}
					className="tempo-numeric px-2 text-right read-only:bg-muted/40 @3xl:px-3"
					onChange={(event) => logger.setEntry("reps", event.target.value)}
				/>
			</label>
			<p className="workout-set-previous tempo-numeric text-xs text-muted-foreground">
				<span className="workout-previous-label">Previous: </span>
				{previous ? formatSetText(previous, loadType) : "—"}
			</p>
			<div className="workout-set-complete min-w-0">
				<Button
					type="button"
					size="sm"
					variant={set.completed ? "secondary" : "outline"}
					className="w-full px-2"
					aria-label={actionName}
					aria-pressed={set.completed}
					aria-disabled={saving || undefined}
					aria-busy={saving || undefined}
					onClick={() => void logger.toggleLogged()}
				>
					{set.completed ? (
						<Check aria-hidden="true" />
					) : (
						<Circle aria-hidden="true" />
					)}
					{actionLabel}
				</Button>
			</div>
			<div className="workout-set-details justify-self-end">{details}</div>
			{timed && !set.completed && (
				<WorkoutTimer
					key={`${repUnit}:${entries.reps}`}
					getDuration={() => {
						const target = logger.validateEntry("reps");
						if (target === undefined) return;
						return repUnit === REPETITION_UNIT.minutes ? target * 60 : target;
					}}
					onTooLong={logger.refuseTimer}
					disabled={saving}
				/>
			)}
			<div className={error ? "workout-set-extra" : "sr-only"}>
				<InlineFeedback id={id} error message={error} />
			</div>
		</fieldset>
	);
}
