import { isDefaultRepetitionUnit } from "@/lib/units";

/** The reps of a most reps record, with the weight added for them if any. */
export function formatRepsRecord(
	{ reps, addedWeight }: { reps: number; addedWeight: number },
	unit: string,
): string {
	const label = `${reps} ${reps === 1 ? "rep" : "reps"}`;
	return addedWeight > 0 ? `${label} (+${addedWeight} ${unit})` : label;
}

export function formatLastSetHint(set: {
	weight: number;
	reps: number;
	weightUnit?: string | null;
	repetitionUnit?: string | null;
}): string {
	const weightUnit = set.weightUnit?.trim() ?? "";
	const rawRepUnit = set.repetitionUnit?.trim() ?? "";
	const isDefaultRepUnit =
		rawRepUnit === "" || isDefaultRepetitionUnit(rawRepUnit);

	if (set.weight > 0) {
		const weightPart = weightUnit
			? `${set.weight} ${weightUnit}`
			: `${set.weight}`;
		const repPart = isDefaultRepUnit
			? `${set.reps}`
			: `${set.reps} ${rawRepUnit}`;
		return `${weightPart} × ${repPart}`;
	}

	const repUnitLabel = isDefaultRepUnit ? "reps" : rawRepUnit;
	return `${set.reps} ${repUnitLabel}`;
}
