import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { REPETITION_UNITS, WEIGHT_UNITS } from "@/lib/units";
import { readExerciseFiles } from "./build";
import { checkCatalog } from "./checks";
import { CATALOG_LOOKUPS } from "./lookups";

it("has valid content in every exercise file", () => {
	const { exercises, problems, missingInstructions } = checkCatalog(
		readExerciseFiles(fileURLToPath(new URL("./exercises/", import.meta.url))),
	);
	if (missingInstructions.length > 0) {
		console.log(
			`${missingInstructions.length} of ${exercises.length} exercises still need instructions: ${missingInstructions.join(", ")}`,
		);
	}
	expect(problems).toEqual([]);
});

it("has the approved equipment, muscles, categories and units", () => {
	expect(CATALOG_LOOKUPS.equipment).toHaveLength(20);
	expect(CATALOG_LOOKUPS.muscleGroups).toHaveLength(19);
	expect(CATALOG_LOOKUPS.categories).toHaveLength(8);
	// In seeding order, because the first unit is the fallback default.
	expect(CATALOG_LOOKUPS.repetitionUnits.map(({ name }) => name)).toEqual([
		...REPETITION_UNITS,
	]);
	expect(CATALOG_LOOKUPS.weightUnits.map(({ name }) => name)).toEqual([
		...WEIGHT_UNITS,
	]);
});
