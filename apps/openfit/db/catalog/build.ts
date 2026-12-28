import { readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkCatalog, type ExerciseSource } from "./checks";
import type { Catalog, CatalogExercise, IllustrationManifest } from "./format";
import { CATALOG_LOOKUPS, type CatalogLookup } from "./lookups";

/** Everything in an `exercises/` folder except hidden files such as `.gitkeep`. */
export function readExerciseFiles(dir: string): ExerciseSource[] {
	return readdirSync(dir, { withFileTypes: true })
		.filter((entry) => !entry.name.startsWith("."))
		.map((entry) => ({
			file: entry.name,
			// A folder has no text, and the checks reject it by its name.
			text: entry.isFile() ? readFileSync(join(dir, entry.name), "utf8") : "",
		}))
		.sort((a, b) => (a.file < b.file ? -1 : 1));
}

/** Combines the exercise files with the lookups. Throws on invalid content. */
export function buildCatalog(
	files: readonly ExerciseSource[],
	version: string,
): Catalog {
	const { exercises, problems } = checkCatalog(files);
	if (problems.length > 0) {
		throw new Error(
			[
				"The Exercise catalog is not valid:",
				...problems.map((problem) => `- ${problem}`),
			].join("\n"),
		);
	}
	return { version, ...CATALOG_LOOKUPS, exercises };
}

/**
 * Writes a generated file. Commands that run side by side each build it, so
 * it is put in place whole and none of them reads half a file.
 */
export function writeGenerated(
	content: Catalog | IllustrationManifest,
	file: string,
): void {
	const partial = `${file}.${process.pid}`;
	writeFileSync(partial, `${JSON.stringify(content)}\n`);
	renameSync(partial, file);
}

function table(headings: string[], rows: string[][]): string {
	return [headings, headings.map(() => "---"), ...rows]
		.map(
			(cells) =>
				`| ${cells.map((cell) => cell.replaceAll("|", "\\|")).join(" | ")} |`,
		)
		.join("\n");
}

function metadataRow(exercise: CatalogExercise, catalog: Catalog): string[] {
	const nameOf = (entries: readonly CatalogLookup[], key: string) =>
		entries.find((entry) => entry.key === key)?.name ?? key;
	const muscles = (keys: string[]) =>
		keys.map((key) => nameOf(catalog.muscleGroups, key)).join(", ");
	const { watch } = exercise;
	const other = [
		exercise.retired && "retired",
		exercise.trainingTypeOf && `training type of: ${exercise.trainingTypeOf}`,
		exercise.unassistedVersion &&
			`unassisted version: ${exercise.unassistedVersion}`,
		watch &&
			`watch: ${watch.healthkit}${watch.location ? ` (${watch.location})` : ""}, ${watch.healthConnect}`,
	];
	return [
		exercise.name,
		exercise.catalogKey,
		exercise.equipment ? nameOf(catalog.equipment, exercise.equipment) : "None",
		exercise.level,
		muscles(exercise.primaryMuscles),
		muscles(exercise.secondaryMuscles),
		exercise.force ?? "",
		exercise.mechanic ?? "",
		exercise.loadType,
		exercise.aliases
			.map(({ alias, importDefault }) =>
				importDefault ? `**${alias}**` : alias,
			)
			.join(", "),
		other.filter(Boolean).join("; "),
	];
}

/** The catalog as Markdown tables, for a person to read and approve. */
export function renderTables(catalog: Catalog): string {
	const { exercises } = catalog;
	const sections = [
		`# Exercise catalog ${catalog.version}`,
		`${exercises.length} exercises. **Bold** aliases are import defaults.`,
	];
	for (const category of catalog.categories) {
		const rows = exercises
			.filter((exercise) => exercise.category === category.key)
			.map((exercise) => metadataRow(exercise, catalog));
		if (rows.length > 0) {
			sections.push(
				`## ${category.name} (${rows.length})`,
				table(
					[
						"Exercise",
						"Key",
						"Equipment",
						"Level",
						"Primary",
						"Secondary",
						"Force",
						"Mechanic",
						"Load type",
						"Aliases",
						"Other",
					],
					rows,
				),
			);
		}
	}
	if (exercises.length > 0) {
		sections.push(
			"## Instructions",
			table(
				["Exercise", "Instructions"],
				exercises.map(({ name, instructions, noInstructionsReason }) => [
					name,
					noInstructionsReason
						? `_${noInstructionsReason}_`
						: instructions
								.map((step, index) => `${index + 1}. ${step}`)
								.join("<br>"),
				]),
			),
		);
	}
	return `${sections.join("\n\n")}\n`;
}
