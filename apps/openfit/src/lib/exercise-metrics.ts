import { REPETITION_UNIT } from "@/lib/units";

export function formatLastSetHint(set: {
	weight: number;
	reps: number;
	weightUnit?: string | null;
	repetitionUnit?: string | null;
}): string {
	const weightUnit = set.weightUnit?.trim() ?? "";
	const rawRepUnit = set.repetitionUnit?.trim() ?? "";
	const isDefaultRepUnit =
		rawRepUnit === "" ||
		rawRepUnit.toLowerCase() === "reps" ||
		rawRepUnit.toLowerCase() === REPETITION_UNIT.repetitions.toLowerCase();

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
