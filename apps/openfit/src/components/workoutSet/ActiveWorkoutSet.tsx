import { Check, Circle } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Input } from "@/components/ui/Input";
import { formatLastSetHint } from "@/lib/exercise-metrics";
import { parseSetInput } from "@/lib/set-input";
import type { LastPerformanceSetDto, WorkoutSet } from "@/lib/types";
import {
	isDefaultRepetitionUnit,
	isTimeRepetitionUnit,
	REPETITION_UNIT,
} from "@/lib/units";

import { WorkoutTimer } from "./WorkoutTimer";

export function ActiveWorkoutSet({
	set,
	label,
	context,
	next,
	previous,
	details,
	reorder,
	save,
}: {
	set: WorkoutSet;
	label: string;
	context: string;
	next: boolean;
	previous?: LastPerformanceSetDto;
	details: (busy: boolean) => ReactNode;
	reorder?: ReactNode;
	save: (update: {
		completed: boolean;
		weight?: number;
		reps?: number;
	}) => Promise<void>;
}) {
	const id = useId();
	const [weightDraft, setWeightDraft] = useState<string>();
	const [repsDraft, setRepsDraft] = useState<string>();
	const [error, setError] = useState<string>();
	const [invalid, setInvalid] = useState<"weight" | "reps">();
	const [pending, setPending] = useState(false);
	const lock = useRef(false);
	const weightUnit = set.weightUnit.name;
	const repUnit = set.repetitionUnit.name;
	const timed = isTimeRepetitionUnit(repUnit);
	const targetLabel = timed
		? `Time (${repUnit.toLowerCase()})`
		: isDefaultRepetitionUnit(repUnit)
			? "Reps"
			: `Reps (${repUnit})`;
	const actionLabel = pending
		? "Saving…"
		: set.completed
			? "Logged"
			: timed
				? "Complete"
				: "Log";
	const actionName = `${actionLabel}${set.completed && !pending ? ": unmark" : ""} ${context}`;
	const weight = weightDraft ?? String(set.weight);
	const reps = repsDraft ?? String(set.reps);

	const validateReps = () => {
		const parsed = parseSetInput(reps, "reps");
		if (parsed === undefined) {
			setInvalid("reps");
			setError(
				`Enter ${timed ? `time in ${repUnit.toLowerCase()}` : "reps"} as a whole number, including 0.`,
			);
		}
		return parsed;
	};
	const toggleLogged = async () => {
		if (lock.current) return;
		const completed = !set.completed;
		const update: Parameters<typeof save>[0] = { completed };
		if (completed) {
			const parsed = parseSetInput(weight, "weight");
			if (parsed === undefined) {
				setInvalid("weight");
				setError("Enter a valid weight, including 0.");
				return;
			}
			const parsedReps = validateReps();
			if (parsedReps === undefined) return;
			update.weight = parsed;
			update.reps = parsedReps;
		}
		lock.current = true;
		setPending(true);
		setError(undefined);
		setInvalid(undefined);
		try {
			await save(update);
			setWeightDraft(undefined);
			setRepsDraft(undefined);
		} catch {
			setError(
				completed
					? "Set wasn’t saved. Try logging it again."
					: "Couldn’t unmark this set. Try again.",
			);
		} finally {
			lock.current = false;
			setPending(false);
		}
	};
	const clearError = () => {
		setError(undefined);
		setInvalid(undefined);
	};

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
				className="workout-set-weight min-w-0 space-y-1 text-xs text-muted-foreground"
			>
				<span>Weight ({weightUnit})</span>
				<Input
					type="text"
					id={`${id}-weight`}
					inputMode="decimal"
					value={set.completed ? set.weight : weight}
					readOnly={set.completed || pending}
					aria-invalid={invalid === "weight" || undefined}
					aria-describedby={invalid === "weight" ? id : undefined}
					className="tempo-numeric px-2 text-right read-only:bg-muted/40 @3xl:px-3"
					onChange={(event) => {
						setWeightDraft(event.target.value);
						clearError();
					}}
				/>
			</label>
			<label
				htmlFor={`${id}-reps`}
				className="workout-set-reps min-w-0 space-y-1 text-xs text-muted-foreground"
			>
				<span>{targetLabel}</span>
				<Input
					type="text"
					id={`${id}-reps`}
					inputMode="numeric"
					value={set.completed ? set.reps : reps}
					readOnly={set.completed || pending}
					aria-invalid={invalid === "reps" || undefined}
					aria-describedby={invalid === "reps" ? id : undefined}
					className="tempo-numeric px-2 text-right read-only:bg-muted/40 @3xl:px-3"
					onChange={(event) => {
						setRepsDraft(event.target.value);
						clearError();
					}}
				/>
			</label>
			<p className="workout-set-previous tempo-numeric text-xs text-muted-foreground">
				<span className="workout-previous-label">Previous: </span>
				{previous ? formatLastSetHint(previous) : "—"}
			</p>
			<div className="workout-set-complete min-w-0">
				<Button
					type="button"
					size="sm"
					variant={set.completed ? "secondary" : "outline"}
					className="w-full px-2"
					aria-label={actionName}
					aria-pressed={set.completed}
					aria-disabled={pending || undefined}
					aria-busy={pending || undefined}
					onClick={() => void toggleLogged()}
				>
					{set.completed ? (
						<Check aria-hidden="true" />
					) : (
						<Circle aria-hidden="true" />
					)}
					{actionLabel}
				</Button>
			</div>
			<div className="workout-set-details justify-self-end">
				{details(pending)}
			</div>
			{timed && !set.completed && (
				<WorkoutTimer
					key={`${repUnit}:${reps}`}
					getDuration={() => {
						const target = validateReps();
						if (target === undefined) return;
						clearError();
						return repUnit === REPETITION_UNIT.minutes ? target * 60 : target;
					}}
					disabled={pending}
				/>
			)}
			<div className={error ? "workout-set-extra" : "sr-only"}>
				<InlineFeedback id={id} error message={error} />
			</div>
		</fieldset>
	);
}
