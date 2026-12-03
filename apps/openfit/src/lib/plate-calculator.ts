export type PlateUnit = "lbs" | "kg";

export type PlateCount = {
	weight: number;
	count: number;
};

export type BarbellPlateCalculation = {
	platesPerSide: PlateCount[];
	perSideWeight: number;
	achievableWeight: number;
	remainder: number;
	isExact: boolean;
	belowBarWeight: boolean;
};

export const STANDARD_PLATES: Record<PlateUnit, readonly number[]> = {
	lbs: [45, 35, 25, 10, 5, 2.5],
	kg: [25, 20, 15, 10, 5, 2.5, 1.25],
};

export const BAR_WEIGHT_PRESETS: Record<PlateUnit, readonly number[]> = {
	lbs: [45, 35, 15],
	kg: [20, 15, 10],
};

export const DEFAULT_BAR_WEIGHT: Record<PlateUnit, number> = {
	lbs: 45,
	kg: 20,
};

const WEIGHT_SCALE = 1_000;

function toScaledInteger(value: number): number {
	return Math.round(value * WEIGHT_SCALE);
}

function fromScaledInteger(value: number): number {
	return value / WEIGHT_SCALE;
}

export function resolvePlateUnit(unitName?: string | null): PlateUnit {
	const normalized = unitName?.trim().toLowerCase();
	if (
		normalized === "kg" ||
		normalized === "kgs" ||
		normalized === "kilogram" ||
		normalized === "kilograms"
	) {
		return "kg";
	}
	return "lbs";
}

export function calculateBarbellPlates({
	targetWeight,
	barWeight,
	unit,
}: {
	targetWeight: number;
	barWeight: number;
	unit: PlateUnit;
}): BarbellPlateCalculation {
	const safeTarget = Number.isFinite(targetWeight)
		? Math.max(0, targetWeight)
		: 0;
	const safeBar = Number.isFinite(barWeight) ? Math.max(0, barWeight) : 0;

	const targetScaled = toScaledInteger(safeTarget);
	const barScaled = toScaledInteger(safeBar);

	if (targetScaled < barScaled) {
		return {
			platesPerSide: [],
			perSideWeight: 0,
			achievableWeight: fromScaledInteger(barScaled),
			remainder: 0,
			isExact: false,
			belowBarWeight: true,
		};
	}

	let remainingPerSideScaled = Math.floor((targetScaled - barScaled) / 2);
	let loadedPerSideScaled = 0;
	const platesPerSide: PlateCount[] = [];

	for (const plate of STANDARD_PLATES[unit]) {
		const plateScaled = toScaledInteger(plate);
		const count = Math.floor(remainingPerSideScaled / plateScaled);
		if (count > 0) {
			platesPerSide.push({ weight: plate, count });
			const addedScaled = count * plateScaled;
			loadedPerSideScaled += addedScaled;
			remainingPerSideScaled -= addedScaled;
		}
	}

	const achievableScaled = barScaled + loadedPerSideScaled * 2;
	const remainderScaled = targetScaled - achievableScaled;

	return {
		platesPerSide,
		perSideWeight: fromScaledInteger(loadedPerSideScaled),
		achievableWeight: fromScaledInteger(achievableScaled),
		remainder: fromScaledInteger(remainderScaled),
		isExact: remainderScaled === 0,
		belowBarWeight: false,
	};
}
