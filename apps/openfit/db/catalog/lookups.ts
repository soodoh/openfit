import { REPETITION_UNIT, WEIGHT_UNIT } from "@/lib/units";

/** A built-in piece of equipment, muscle, category or unit. */
export type CatalogLookup = {
	/** Permanent once released, also when the name changes. */
	key: string;
	name: string;
	/** Kept only for instances that still use it, and hidden from pickers. */
	retired?: true;
};

export type CatalogEquipment = CatalogLookup & {
	/**
	 * The key of the equipment this was split from. Gyms that have the original
	 * get this one too.
	 */
	splitFrom?: string;
};

export type CatalogLookups = {
	equipment: readonly CatalogEquipment[];
	muscleGroups: readonly CatalogLookup[];
	categories: readonly CatalogLookup[];
	repetitionUnits: readonly CatalogLookup[];
	weightUnits: readonly CatalogLookup[];
};

/**
 * Every built-in lookup. An exercise that needs no equipment has none, so
 * there is no "Bodyweight" equipment. Units are in the order they are seeded,
 * and the first of each kind is the fallback default.
 */
export const CATALOG_LOOKUPS: CatalogLookups = {
	equipment: [
		{ key: "barbell", name: "Barbell" },
		{ key: "dumbbell", name: "Dumbbell" },
		{ key: "ez-curl-bar", name: "EZ Curl Bar" },
		{ key: "trap-bar", name: "Trap Bar" },
		{ key: "kettlebell", name: "Kettlebell" },
		{ key: "weight-plate", name: "Weight Plate" },
		{ key: "cable", name: "Cable" },
		{ key: "machine", name: "Machine" },
		{ key: "smith-machine", name: "Smith Machine" },
		{ key: "pull-up-bar", name: "Pull-Up Bar" },
		{ key: "dip-bars", name: "Dip Bars" },
		{ key: "rings-suspension", name: "Rings / Suspension" },
		{ key: "resistance-band", name: "Resistance Band" },
		{ key: "medicine-ball", name: "Medicine Ball" },
		{ key: "stability-ball", name: "Stability Ball" },
		{ key: "foam-roller", name: "Foam Roller" },
		{ key: "plyo-box", name: "Plyo Box" },
		{ key: "sled", name: "Sled" },
		{ key: "cardio-machine", name: "Cardio Machine" },
		{ key: "other", name: "Other" },
	],
	muscleGroups: [
		{ key: "abdominals", name: "Abdominals" },
		{ key: "abductors", name: "Abductors" },
		{ key: "adductors", name: "Adductors" },
		{ key: "biceps", name: "Biceps" },
		{ key: "calves", name: "Calves" },
		{ key: "cardio", name: "Cardio" },
		{ key: "chest", name: "Chest" },
		{ key: "forearms", name: "Forearms" },
		{ key: "full-body", name: "Full Body" },
		{ key: "glutes", name: "Glutes" },
		{ key: "hamstrings", name: "Hamstrings" },
		{ key: "lats", name: "Lats" },
		{ key: "lower-back", name: "Lower Back" },
		{ key: "neck", name: "Neck" },
		{ key: "quadriceps", name: "Quadriceps" },
		{ key: "shoulders", name: "Shoulders" },
		{ key: "traps", name: "Traps" },
		{ key: "triceps", name: "Triceps" },
		{ key: "upper-back", name: "Upper Back" },
	],
	categories: [
		{ key: "strength", name: "Strength" },
		{ key: "powerlifting", name: "Powerlifting" },
		{ key: "olympic-weightlifting", name: "Olympic Weightlifting" },
		{ key: "strongman", name: "Strongman" },
		{ key: "plyometrics", name: "Plyometrics" },
		{ key: "cardio", name: "Cardio" },
		{ key: "mobility", name: "Mobility" },
		{ key: "sports-classes", name: "Sports & Classes" },
	],
	repetitionUnits: [
		{ key: "repetitions", name: REPETITION_UNIT.repetitions },
		{ key: "seconds", name: REPETITION_UNIT.seconds },
		{ key: "minutes", name: REPETITION_UNIT.minutes },
		{ key: "miles", name: REPETITION_UNIT.miles },
		{ key: "kilometers", name: REPETITION_UNIT.kilometers },
	],
	weightUnits: [
		{ key: "lb", name: WEIGHT_UNIT.lb },
		{ key: "kg", name: WEIGHT_UNIT.kg },
		{ key: "body-weight", name: WEIGHT_UNIT.bodyWeight },
	],
};
