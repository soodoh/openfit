import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { CatalogExercise } from "./format";
import { generateCatalogFiles } from "./generate";
import { CATALOG_LOOKUPS } from "./lookups";

const PLANK: CatalogExercise = {
	catalogKey: "plank",
	name: "Plank",
	category: "strength",
	equipment: null,
	aliases: [],
	loadType: "bodyweight",
	trainingTypeOf: null,
	watch: null,
	primaryMuscles: ["abdominals"],
	secondaryMuscles: [],
	level: "beginner",
	force: "static",
	mechanic: "isolation",
	instructions: [],
	noInstructionsReason: "missing",
	unassistedVersion: null,
};

// A stand-in for apps/openfit, with what the build reads from there.
let appDir: string;

beforeEach(() => {
	appDir = mkdtempSync(join(tmpdir(), "openfit-generate-"));
	mkdirSync(join(appDir, "db/catalog/exercises"), { recursive: true });
	mkdirSync(join(appDir, "public/catalog-images"), { recursive: true });
	writeFileSync(join(appDir, "package.json"), '{ "version": "1.2.3" }');
});

afterEach(() => rmSync(appDir, { recursive: true }));

function save(exercise: CatalogExercise) {
	writeFileSync(
		join(appDir, `db/catalog/exercises/${exercise.catalogKey}.json`),
		JSON.stringify(exercise),
	);
}

const readGenerated = (name: string) =>
	JSON.parse(readFileSync(join(appDir, "db/catalog", name), "utf8"));

const builtFiles = () => readdirSync(join(appDir, "db/catalog")).sort();

it("writes the catalog and the illustrations next to the exercise files", () => {
	save(PLANK);

	generateCatalogFiles(appDir);

	expect(readGenerated("catalog.generated.json")).toEqual({
		version: "1.2.3",
		...CATALOG_LOOKUPS,
		exercises: [PLANK],
	});
	expect(readGenerated("illustrations.generated.json")).toEqual({});
});

it("names the problems of an invalid exercise file and writes nothing", () => {
	save({ ...PLANK, equipment: "body-only" });

	expect(() => generateCatalogFiles(appDir)).toThrow(
		'The Exercise catalog is not valid:\n- plank.json: unknown equipment "body-only"',
	);
	expect(builtFiles()).toEqual(["exercises"]);
});

it("names the problems of invalid illustrations and writes nothing", () => {
	save(PLANK);
	writeFileSync(join(appDir, "public/catalog-images/notes.txt"), "");

	expect(() => generateCatalogFiles(appDir)).toThrow(
		"The catalog illustrations in public/catalog-images are not valid:\n- notes.txt: is not an illustration file",
	);
	expect(builtFiles()).toEqual(["exercises"]);
});
