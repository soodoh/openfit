import { type RefObject, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import {
	DurationInput,
	parseDurationToSeconds,
} from "@/components/ui/DurationInput";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Input } from "@/components/ui/Input";
import { useBulkEditSetGroup } from "@/hooks";
import { weightLabel } from "@/lib/exercise-metrics";
import { offeredLookups } from "@/lib/lookups";
import { parseSetInput } from "@/lib/set-input";
import type { Units, WorkoutSetGroup } from "@/lib/types";

type Props = {
	open: boolean;
	onClose: () => void;
	units: Units;
	setGroup: WorkoutSetGroup;
	groupTitle: string;
	returnFocusRef?: RefObject<HTMLElement | null>;
};

export function BulkEditSetModal(props: Props) {
	const mutation = useBulkEditSetGroup();
	return (
		<Dialog
			open={props.open}
			onOpenChange={(open) => {
				if (!open && !mutation.isPending) props.onClose();
			}}
		>
			{props.open && <BulkEditForm {...props} mutation={mutation} />}
		</Dialog>
	);
}

function BulkEditForm({
	onClose,
	setGroup,
	units,
	groupTitle,
	returnFocusRef,
	mutation,
}: Props & { mutation: ReturnType<typeof useBulkEditSetGroup> }) {
	const id = useId();
	const [reps, setReps] = useState("");
	const [weight, setWeight] = useState("");
	const [rest, setRest] = useState("");
	const [repUnitId, setRepUnitId] = useState<string>();
	const [weightUnitId, setWeightUnitId] = useState<string>();
	const [error, setError] = useState<string>();
	const lock = useRef(false);
	// One field sets every set's weight, so it is only as specific as all of them.
	// A hidden exercise's set is worded as external.
	const loadTypes = new Set(
		setGroup.sets.map((set) => set.exercise?.loadType ?? "external"),
	);
	const weightName = weightLabel(
		loadTypes.size === 1 ? [...loadTypes][0] : undefined,
	);
	const dirty = Boolean(reps || weight || rest || repUnitId || weightUnitId);
	const save = async () => {
		if (lock.current || !dirty) return;
		const nextReps = parseSetInput(reps, "reps");
		const nextWeight = parseSetInput(weight, "weight");
		const nextRest = parseDurationToSeconds(rest);
		if (
			(reps && nextReps === undefined) ||
			(weight && nextWeight === undefined) ||
			(rest && nextRest === undefined)
		) {
			setError(
				"Enter valid values, or leave fields blank to keep them unchanged.",
			);
			return;
		}
		lock.current = true;
		setError(undefined);
		try {
			await mutation.mutateAsync({
				id: setGroup.id,
				reps: nextReps,
				weight: nextWeight,
				restTime: nextRest,
				repetitionUnitId: repUnitId,
				weightUnitId,
			});
			onClose();
		} catch {
			setError("Couldn’t update these sets. Try again.");
		} finally {
			lock.current = false;
		}
	};
	return (
		<DialogContent
			dirty={dirty || mutation.isPending}
			returnFocusRef={returnFocusRef}
			className="sm:max-w-md"
		>
			<DialogHeader>
				<DialogTitle>Bulk Update Sets</DialogTitle>
				<DialogDescription>
					{groupTitle} · {setGroup.sets.length}{" "}
					{setGroup.sets.length === 1 ? "set" : "sets"}, including logged sets.
					Blank fields and unchanged units are kept as-is.
				</DialogDescription>
			</DialogHeader>
			<form
				className="space-y-4"
				onSubmit={(event) => {
					event.preventDefault();
					void save();
				}}
			>
				<div className="grid grid-cols-2 items-end gap-2">
					<label htmlFor={`${id}-reps-input`} className="space-y-1 text-sm">
						Reps / time
						<Input
							id={`${id}-reps-input`}
							type="text"
							inputMode="numeric"
							value={reps}
							onChange={(event) => setReps(event.target.value)}
						/>
					</label>
					<label className="min-w-0 space-y-1 text-sm">
						Reps unit
						<select
							className="tempo-touch-target tempo-focus h-10 w-full rounded-control border border-input bg-background px-2"
							value={repUnitId ?? ""}
							onChange={(event) =>
								setRepUnitId(event.target.value || undefined)
							}
						>
							<option value="">Keep current</option>
							{offeredLookups(units.repetitionUnits).map((unit) => (
								<option key={unit.id} value={unit.id}>
									{unit.name}
								</option>
							))}
						</select>
					</label>
					<label htmlFor={`${id}-weight-input`} className="space-y-1 text-sm">
						{weightName}
						<Input
							id={`${id}-weight-input`}
							type="text"
							inputMode="decimal"
							value={weight}
							onChange={(event) => setWeight(event.target.value)}
						/>
					</label>
					<label className="min-w-0 space-y-1 text-sm">
						Weight unit
						<select
							className="tempo-touch-target tempo-focus h-10 w-full rounded-control border border-input bg-background px-2"
							value={weightUnitId ?? ""}
							onChange={(event) =>
								setWeightUnitId(event.target.value || undefined)
							}
						>
							<option value="">Keep current</option>
							{offeredLookups(units.weightUnits).map((unit) => (
								<option key={unit.id} value={unit.id}>
									{unit.name}
								</option>
							))}
						</select>
					</label>
				</div>
				<label htmlFor={`${id}-rest-input`} className="block space-y-1 text-sm">
					Rest time (MM:ss)
					<DurationInput
						id={`${id}-rest-input`}
						value={rest}
						onChange={setRest}
						placeholder="Keep current"
					/>
				</label>
				<InlineFeedback message={error} error />
				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						onClick={() => {
							if (!lock.current) onClose();
						}}
					>
						Cancel
					</Button>
					<Button type="submit" aria-disabled={!dirty || mutation.isPending}>
						{mutation.isPending ? "Updating…" : "Update"}
					</Button>
				</DialogFooter>
			</form>
		</DialogContent>
	);
}

export default BulkEditSetModal;
