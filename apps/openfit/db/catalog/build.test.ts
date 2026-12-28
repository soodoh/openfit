import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	buildCatalog,
	readExerciseFiles,
	renderTables,
	writeGenerated,
} from "./build";
import type { CatalogExercise } from "./format";
import { CATALOG_LOOKUPS } from "./lookups";

const PULL_UP: CatalogExercise = {
	catalogKey: "pull-up",
	name: "Pull-Up",
	category: "strength",
	equipment: "pull-up-bar",
	aliases: [
		{ alias: "Overhand Pull-Up", importDefault: true },
		{ alias: "Strict | Pull-Up", importDefault: false },
	],
	loadType: "bodyweight",
	trainingTypeOf: null,
	watch: null,
	primaryMuscles: ["lats"],
	secondaryMuscles: ["biceps", "upper-back"],
	level: "intermediate",
	force: "pull",
	mechanic: "compound",
	instructions: [
		"Hang from the bar with straight arms and your palms facing away.",
		"Drive your elbows down until your chin clears the bar, then lower yourself under control.",
	],
	noInstructionsReason: null,
	unassistedVersion: null,
};
const ASSISTED: CatalogExercise = {
	...PULL_UP,
	catalogKey: "band-assisted-pull-up",
	name: "Band-Assisted Pull-Up",
	equipment: "resistance-band",
	aliases: [],
	loadType: "assisted",
	instructions: [],
	noInstructionsReason: "missing",
	unassistedVersion: "pull-up",
};
const RUNNING: CatalogExercise = {
	...PULL_UP,
	catalogKey: "running",
	name: "Running",
	category: "cardio",
	equipment: null,
	aliases: [],
	loadType: "external",
	watch: {
		healthkit: "running",
		location: "outdoor",
		healthConnect: "RUNNING",
	},
	primaryMuscles: ["cardio"],
	secondaryMuscles: [],
	level: "beginner",
	force: null,
	mechanic: null,
	instructions: [],
	noInstructionsReason: "not-needed",
	retired: true,
};

let root: string;
let exercisesDir: string;
let outFile: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "openfit-catalog-"));
	exercisesDir = join(root, "exercises");
	outFile = join(root, "catalog.generated.json");
	mkdirSync(exercisesDir);
	writeFileSync(join(exercisesDir, ".gitkeep"), "");
});

afterEach(() => rmSync(root, { recursive: true }));

function save(...exercises: CatalogExercise[]) {
	for (const exercise of exercises) {
		writeFileSync(
			join(exercisesDir, `${exercise.catalogKey}.json`),
			JSON.stringify(exercise),
		);
	}
}

function build() {
	return buildCatalog(readExerciseFiles(exercisesDir), "1.2.3");
}

describe("the combined file", () => {
	it("holds the version, the lookups and every exercise, retired ones included", () => {
		save(RUNNING, PULL_UP, ASSISTED);
		writeGenerated(build(), outFile);
		expect(JSON.parse(readFileSync(outFile, "utf8"))).toEqual({
			version: "1.2.3",
			...CATALOG_LOOKUPS,
			exercises: [ASSISTED, PULL_UP, RUNNING],
		});
	});

	it("is built without exercises too", () => {
		expect(build().exercises).toEqual([]);
	});

	it("replaces an earlier one and leaves nothing else behind", () => {
		writeGenerated(build(), outFile);
		save(PULL_UP);
		writeGenerated(build(), outFile);
		expect(JSON.parse(readFileSync(outFile, "utf8")).exercises).toHaveLength(1);
		expect(readdirSync(root).sort()).toEqual([
			"catalog.generated.json",
			"exercises",
		]);
	});

	it("stops on invalid content and names every problem", () => {
		save({ ...PULL_UP, equipment: "body-only" }, { ...RUNNING, force: "push" });
		expect(build).toThrow(
			[
				"The Exercise catalog is not valid:",
				'- pull-up.json: unknown equipment "body-only"',
				"- running.json: must have no force or mechanic",
			].join("\n"),
		);
		expect(existsSync(outFile)).toBe(false);
	});

	it("doesn't skip a file with the wrong extension, or a folder", () => {
		writeFileSync(join(exercisesDir, "pull-up.jsonc"), "{}");
		mkdirSync(join(exercisesDir, "strength"));
		expect(build).toThrow(
			/- pull-up\.jsonc: must be a \.json file\n- strength: must be a \.json file/,
		);
	});
});

describe("the approval tables", () => {
	it("show the metadata by category, then the instructions", () => {
		save(PULL_UP, ASSISTED, RUNNING);
		expect(renderTables(build())).toBe(`# Exercise catalog 1.2.3

3 exercises. **Bold** aliases are import defaults.

## Strength (2)

| Exercise | Key | Equipment | Level | Primary | Secondary | Force | Mechanic | Load type | Aliases | Other |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Band-Assisted Pull-Up | band-assisted-pull-up | Resistance Band | intermediate | Lats | Biceps, Upper Back | pull | compound | assisted |  | unassisted version: pull-up |
| Pull-Up | pull-up | Pull-Up Bar | intermediate | Lats | Biceps, Upper Back | pull | compound | bodyweight | **Overhand Pull-Up**, Strict \\| Pull-Up |  |

## Cardio (1)

| Exercise | Key | Equipment | Level | Primary | Secondary | Force | Mechanic | Load type | Aliases | Other |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Running | running | None | beginner | Cardio |  |  |  | external |  | retired; watch: running (outdoor), RUNNING |

## Instructions

| Exercise | Instructions |
| --- | --- |
| Band-Assisted Pull-Up | _missing_ |
| Pull-Up | 1. Hang from the bar with straight arms and your palms facing away.<br>2. Drive your elbows down until your chin clears the bar, then lower yourself under control. |
| Running | _not-needed_ |
`);
	});
});
