// Compares the Exercise catalog files with what the maintainer approved: the
// metadata tables posted on the issue tracker and the research manifest. See
// "Metadata batches" in docs/catalog-authoring.md.
//
//   bun scripts/check-catalog-approval.ts --manifest <manifest.json> \
//     [--exercises db/catalog/exercises] <approval.md>...
//
// It reports every exercise file, so pass the approval of every batch. Exits 1
// on a difference or an unreadable table row, and 2 when it can't run.
//
// It imports only Node's own modules, so that a reviewer can run a copy of the
// base branch's version against another branch's JSON files, without installing
// anything.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";

const USAGE =
	"Usage: bun scripts/check-catalog-approval.ts --manifest <manifest.json> [--exercises <directory>] <approval.md>...";

const COLUMNS = [
	"Exercise",
	"Level",
	"Primary",
	"Secondary",
	"Force",
	"Mechanic",
];
/** A table cell for a value that is empty. */
const EMPTY = "–";
const LEVELS = ["beginner", "intermediate", "expert"];
const FORCES = ["push", "pull", "static"];
const MECHANICS = ["compound", "isolation"];
const MUSCLE = /^[a-z]+(?:-[a-z]+)*$/;

const APPROVED_FIELDS = [
	"level",
	"primaryMuscles",
	"secondaryMuscles",
	"force",
	"mechanic",
] as const;
const MANIFEST_FIELDS = [
	"catalogKey",
	"name",
	"category",
	"equipment",
	"aliases",
	"loadType",
	"trainingTypeOf",
	"watch",
] as const;

/**
 * The full bodyweight candidates that stay `external`, as
 * docs/catalog-authoring.md lists them under "Values from the manifest".
 */
const KEPT_EXTERNAL = new Set([
	"handstand-push-up",
	"kipping-handstand-push-up",
	"deficit-handstand-push-up",
	"rope-climb",
	"legless-rope-climb",
	"scapular-pull-up",
	"front-lever-row",
	"burpee-pull-up",
]);

type ApprovalRow = {
	exercise: string;
	level: string;
	primaryMuscles: string[];
	secondaryMuscles: string[];
	force: string | null;
	mechanic: string | null;
};

type ManifestEntry = Record<(typeof MANIFEST_FIELDS)[number], unknown> & {
	catalogKey: string;
	name: string;
	bodyweightCandidate: "full" | "partial" | null;
};

type ExerciseFile = Record<string, unknown>;

function cells(line: string): string[] {
	return line
		.trim()
		.replace(/^\||\|$/g, "")
		.split("|")
		.map((cell) => cell.trim());
}

function muscles(cell: string): string[] | undefined {
	if (cell === EMPTY) {
		return [];
	}
	const keys = cell.split(",").map((key) => key.trim());
	return keys.every((key) => MUSCLE.test(key)) ? keys : undefined;
}

function optional(cell: string, values: string[]): string | null | undefined {
	if (cell === EMPTY) {
		return null;
	}
	return values.includes(cell) ? cell : undefined;
}

function readRow(line: string): ApprovalRow | undefined {
	const values = cells(line);
	if (values.length !== COLUMNS.length) {
		return undefined;
	}
	const [exercise, level, primary, secondary, force, mechanic] = values;
	const row = {
		exercise,
		level,
		primaryMuscles: muscles(primary),
		secondaryMuscles: muscles(secondary),
		force: optional(force, FORCES),
		mechanic: optional(mechanic, MECHANICS),
	};
	return exercise &&
		LEVELS.includes(level) &&
		Object.values(row).every((value) => value !== undefined)
		? (row as ApprovalRow)
		: undefined;
}

/**
 * The rows of every approval table in a Markdown file. A table ends at a blank
 * line. Tables about something else are passed over, but a line that looks like
 * part of an approval table and can't be read is an error.
 */
function readApproval(path: string): {
	rows: ApprovalRow[];
	errors: string[];
} {
	const lines = readFileSync(path, "utf8").split(/\r?\n/);
	const rows: ApprovalRow[] = [];
	const errors: string[] = [];
	const unreadable = (index: number) =>
		errors.push(
			`${path}:${index + 1}: unreadable table row: ${lines[index].trim()}`,
		);

	for (let start = 0; start < lines.length; start++) {
		if (!lines[start].trim().startsWith("|")) {
			continue;
		}
		let end = start;
		while (end < lines.length && lines[end].trim() !== "") {
			end++;
		}
		const header = cells(lines[start]);
		const hasDelimiter =
			end - start > 1 &&
			cells(lines[start + 1]).every((cell) => /^:?-+:?$/.test(cell));

		if (hasDelimiter && isDeepStrictEqual(header, COLUMNS)) {
			for (let index = start + 2; index < end; index++) {
				const row = readRow(lines[index]);
				if (row) {
					rows.push(row);
				} else {
					unreadable(index);
				}
			}
		} else if (
			// Rows cut off from their header, or an approval table with a
			// header that is slightly wrong.
			!hasDelimiter ||
			header.filter((cell) => COLUMNS.slice(1).includes(cell)).length > 1
		) {
			unreadable(start);
		}
		start = end;
	}

	if (rows.length === 0 && errors.length === 0) {
		errors.push(`${path}: no approval table rows`);
	}
	return { rows, errors };
}

function readJson<T>(path: string): T {
	try {
		return JSON.parse(readFileSync(path, "utf8")) as T;
	} catch (error) {
		throw new Error(`${path}: ${(error as Error).message}`);
	}
}

function compare(
	rows: ApprovalRow[],
	manifest: ManifestEntry[],
	files: Map<string, ExerciseFile>,
): string[] {
	const differences: string[] = [];
	const differ = (
		exercise: string,
		field: string,
		approved: unknown,
		actual: unknown,
	) => {
		if (!isDeepStrictEqual(approved, actual)) {
			differences.push(
				`${exercise}: ${field}: approved ${JSON.stringify(approved)}, actual ${JSON.stringify(actual)}`,
			);
		}
	};
	const byName = new Map(manifest.map((entry) => [entry.name, entry]));
	const byKey = new Map(manifest.map((entry) => [entry.catalogKey, entry]));

	const approved = new Set<string>();
	const seen = new Set<string>();
	for (const row of rows) {
		if (seen.has(row.exercise)) {
			differences.push(`${row.exercise}: has more than one approval row`);
			continue;
		}
		seen.add(row.exercise);
		const key = byName.get(row.exercise)?.catalogKey;
		if (key === undefined) {
			differences.push(`${row.exercise}: approved, but not in the manifest`);
			continue;
		}
		approved.add(key);
		const file = files.get(key);
		if (!file) {
			differences.push(
				`${row.exercise}: approved, but there is no file ${key}.json`,
			);
			continue;
		}
		for (const field of APPROVED_FIELDS) {
			differ(row.exercise, field, row[field], file[field]);
		}
	}

	for (const [key, file] of files) {
		const entry = byKey.get(key);
		const exercise = entry?.name ?? String(file.name);
		if (!approved.has(key)) {
			differences.push(`${exercise}: ${key}.json has no approval row`);
		}
		if (!entry) {
			differences.push(`${exercise}: ${key}.json is not in the manifest`);
			continue;
		}
		const expected = {
			...entry,
			loadType:
				entry.bodyweightCandidate === "full" && !KEPT_EXTERNAL.has(key)
					? "bodyweight"
					: entry.loadType,
		};
		for (const field of MANIFEST_FIELDS) {
			differ(exercise, field, expected[field], file[field]);
		}
	}
	return differences;
}

/** Returns the exit status. */
function main(): number {
	const { values, positionals } = parseArgs({
		options: {
			manifest: { type: "string" },
			exercises: { type: "string", default: "db/catalog/exercises" },
		},
		allowPositionals: true,
	});
	if (!values.manifest || positionals.length === 0) {
		console.error(USAGE);
		return 2;
	}

	const approvals = positionals.map(readApproval);
	const errors = approvals.flatMap((approval) => approval.errors);
	if (errors.length > 0) {
		console.error(errors.join("\n"));
		return 1;
	}
	const rows = approvals.flatMap((approval) => approval.rows);
	const files = new Map(
		readdirSync(values.exercises)
			.filter((name) => name.endsWith(".json"))
			.sort()
			.map((name) => [
				name.slice(0, -".json".length),
				readJson<ExerciseFile>(join(values.exercises, name)),
			]),
	);

	const differences = compare(
		rows,
		readJson<ManifestEntry[]>(values.manifest),
		files,
	);
	if (differences.length > 0) {
		console.error(differences.join("\n"));
		console.error(`Differences: ${differences.length}`);
		return 1;
	}
	console.log(
		`${files.size} exercise files match the approval tables (${rows.length} rows) and the manifest.`,
	);
	return 0;
}

try {
	process.exitCode = main();
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 2;
}
