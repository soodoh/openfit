export function calculateEstimated1RM(weight: number, reps: number): number {
	if (
		!Number.isFinite(weight) ||
		!Number.isFinite(reps) ||
		weight <= 0 ||
		reps <= 0
	) {
		return 0;
	}
	if (reps === 1) {
		return weight;
	}
	return Math.round(weight * (1 + reps / 30) * 10) / 10;
}

export function calculateSetVolume(weight: number, reps: number): number {
	if (
		!Number.isFinite(weight) ||
		!Number.isFinite(reps) ||
		weight <= 0 ||
		reps <= 0
	) {
		return 0;
	}
	return weight * reps;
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
		rawRepUnit === "" ||
		rawRepUnit.toLowerCase() === "reps" ||
		rawRepUnit.toLowerCase() === "repetitions";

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
