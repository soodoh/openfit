import {
	array,
	boolean,
	literal,
	number,
	object,
	type output,
	string,
	union,
	enum as zodEnum,
} from "zod";
import { ExerciseLoadTypeEnum } from "@/db/schema/exercises";
import {
	SetGroupTypeEnum,
	type SetType,
	SetTypeEnum,
} from "@/db/schema/workout-types";
import {
	type BodyWeight,
	bodyWeightPairRule,
	bodyWeightRequestFields,
	isBodyWeightPair,
	NO_BODY_WEIGHT,
} from "@/lib/body-weight";
import { isMassUnit, WEIGHT_UNIT } from "@/lib/units";

/**
 * Text conversion for `data-portability.ts`, the only module that may import
 * this one. Both formats share one shape, `OpenFitExport`.
 */

/** The file can't be imported. Nothing was saved. `message` is safe to show the user. */
export class DataImportError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "DataImportError";
	}
}

const exportSetTypeSchema = zodEnum(SetTypeEnum);

const exportSetGroupTypeSchema = zodEnum(SetGroupTypeEnum);

const exportSetSchema = object({
	exerciseName: string().trim().min(1),
	type: exportSetTypeSchema.optional().default("NORMAL"),
	reps: number().int().min(0).optional().default(0),
	repetitionUnit: string().trim().nullable().optional(),
	weight: number().finite().min(0).optional().default(0),
	weightUnit: string().trim().nullable().optional(),
	restTime: number().int().min(0).optional().default(0),
	rpe: number().finite().min(1).max(10).nullable().optional(),
	completed: boolean().optional().default(true),
});

const exportSetGroupSchema = object({
	type: exportSetGroupTypeSchema.optional().default("NORMAL"),
	comment: string().nullable().optional(),
	sets: array(exportSetSchema).optional().default([]),
});

const exportRoutineDaySchema = object({
	description: string().trim().min(1),
	weekdays: array(number().int().min(0).max(6)).optional().default([]),
	setGroups: array(exportSetGroupSchema).optional().default([]),
});

const exportRoutineSchema = object({
	name: string().trim().min(1),
	description: string().nullable().optional(),
	days: array(exportRoutineDaySchema).optional().default([]),
});

/** A file without them, or with both `null`, has no body weight. */
const exportBodyWeightFields = {
	bodyWeight: bodyWeightRequestFields.bodyWeight.default(null),
	bodyWeightUnit: bodyWeightRequestFields.bodyWeightUnit.default(null),
};

const exportSessionSchema = object({
	name: string().trim().min(1),
	notes: string().nullable().optional(),
	impression: number().int().min(1).max(5).nullable().optional(),
	startTime: string().trim().min(1),
	endTime: string().trim().nullable().optional(),
	...exportBodyWeightFields,
	setGroups: array(exportSetGroupSchema).optional().default([]),
}).refine(isBodyWeightPair, bodyWeightPairRule);

const exportCustomExerciseSchema = object({
	name: string().trim().min(1),
	category: string().trim().nullable().optional(),
	level: union([
		literal("beginner"),
		literal("intermediate"),
		literal("expert"),
	])
		.optional()
		.default("beginner"),
	equipment: string().trim().nullable().optional(),
	force: union([literal("push"), literal("pull"), literal("static")])
		.nullable()
		.optional(),
	mechanic: union([literal("compound"), literal("isolation")])
		.nullable()
		.optional(),
	// Files exported before load types existed leave it out.
	loadType: zodEnum(ExerciseLoadTypeEnum).optional().default("external"),
	/** The name of the exercise that an assisted one is linked to. */
	unassistedVersion: string().trim().nullable().optional(),
	primaryMuscles: array(string().trim().min(1)).optional().default([]),
	secondaryMuscles: array(string().trim().min(1)).optional().default([]),
	instructions: array(string().trim().min(1)).optional().default([]),
});

const exportExerciseLoadTypeSchema = object({
	name: string().trim().min(1),
	loadType: zodEnum(ExerciseLoadTypeEnum),
});

const exportGymSchema = object({
	name: string().trim().min(1),
	equipment: array(string().trim().min(1)).optional().default([]),
});

const exportProfileSchema = object({
	theme: string().optional(),
	defaultWeightUnit: string().nullable().optional(),
	defaultRepetitionUnit: string().nullable().optional(),
	...exportBodyWeightFields,
}).refine(isBodyWeightPair, bodyWeightPairRule);

const openFitJsonExportSchema = object({
	version: literal(1),
	exportedAt: string().optional(),
	profile: exportProfileSchema.optional(),
	gyms: array(exportGymSchema).optional().default([]),
	customExercises: array(exportCustomExerciseSchema).optional().default([]),
	// Every exercise the sessions and routines use, shared ones too.
	exerciseLoadTypes: array(exportExerciseLoadTypeSchema).optional().default([]),
	routines: array(exportRoutineSchema).optional().default([]),
	sessions: array(exportSessionSchema).optional().default([]),
});

/** The content of an export file, whichever format it is in. */
export type OpenFitExport = output<typeof openFitJsonExportSchema>;
type ExportSession = OpenFitExport["sessions"][number];
type ExportSet = ExportSession["setGroups"][number]["sets"][number];

export function formatJson(data: OpenFitExport): string {
	return JSON.stringify(data);
}

export function parseJson(jsonText: string): OpenFitExport {
	let parsed: unknown;
	try {
		parsed = JSON.parse(jsonText);
	} catch {
		throw new DataImportError("Invalid JSON file");
	}

	const result = openFitJsonExportSchema.safeParse(parsed);
	if (!result.success) {
		const firstIssue = result.error.issues[0];
		const pathLabel =
			firstIssue && firstIssue.path.length > 0
				? `${firstIssue.path.join(".")}: `
				: "";
		throw new DataImportError(
			`Invalid OpenFit export format (${pathLabel}${firstIssue?.message ?? "validation failed"})`,
		);
	}

	return result.data;
}

const CSV_EXPORT_HEADERS = [
	"Date",
	"Workout Name",
	"Duration (min)",
	"Exercise",
	"Set Order",
	"Set Type",
	"Weight",
	"Weight Unit",
	"Reps",
	"Rep Unit",
	"RPE",
	"Rest (s)",
	"Notes",
	"Body Weight",
	"Body Weight Unit",
] as const;

/**
 * Keeps a spreadsheet from running text as a formula. Text that already has
 * apostrophes before a formula gets one more, so that `unprotectFormula` can
 * always remove exactly one.
 */
function protectFormula(text: string): string {
	return /^'*[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

function unprotectFormula(text: string): string {
	return /^'+[=+\-@\t\r]/.test(text) ? text.slice(1) : text;
}

function escapeCsvField(value: string | number): string {
	const safeText =
		typeof value === "string" ? protectFormula(value) : String(value);
	if (/[",\n\r]/.test(safeText)) {
		return `"${safeText.replaceAll('"', '""')}"`;
	}
	return safeText;
}

/** Blank for a session that is unfinished or ends before it starts. */
function computeDurationMinutes({
	startTime,
	endTime,
}: ExportSession): number | "" {
	if (!endTime) {
		return "";
	}
	const durationMs = Date.parse(endTime) - Date.parse(startTime);
	return durationMs < 0 ? "" : Math.round(durationMs / 60_000);
}

/** One row per set of each session. CSV has no place for the rest of the data. */
export function formatCsv({
	sessions,
}: Pick<OpenFitExport, "sessions">): string {
	const lines: string[] = [CSV_EXPORT_HEADERS.join(",")];
	for (const session of sessions) {
		const duration = computeDurationMinutes(session);
		for (const group of session.setGroups) {
			for (const [index, set] of group.sets.entries()) {
				const row = [
					session.startTime,
					session.name,
					duration,
					set.exerciseName,
					index + 1,
					set.type,
					set.weight,
					set.weightUnit ?? "",
					set.reps,
					set.repetitionUnit ?? "",
					set.rpe ?? "",
					set.restTime,
					session.notes ?? "",
					session.bodyWeight ?? "",
					session.bodyWeightUnit ?? "",
				];
				lines.push(row.map(escapeCsvField).join(","));
			}
		}
	}
	return lines.join("\n");
}

function parseCsvRows(csvText: string): string[][] {
	const text = csvText.replace(/^\uFEFF/, "");
	const rows: string[][] = [];
	let currentRow: string[] = [];
	let currentField = "";
	let inQuotes = false;
	// Fields are taken in slices: adding a character at a time needs gigabytes
	// of memory for a file near the import limit.
	let sliceStart = 0;
	/** Adds the text before `end` to the field and skips the character there. */
	const takeSlice = (end: number) => {
		currentField += text.slice(sliceStart, end);
		sliceStart = end + 1;
	};

	for (let i = 0; i < text.length; i += 1) {
		const char = text[i];

		if (inQuotes) {
			if (char === '"') {
				if (text[i + 1] === '"') {
					// Keeps the first quote of the pair and skips the second.
					takeSlice(i + 1);
					i += 1;
				} else {
					takeSlice(i);
					inQuotes = false;
				}
			}
			continue;
		}

		if (char === '"') {
			takeSlice(i);
			inQuotes = true;
		} else if (char === ",") {
			takeSlice(i);
			currentRow.push(currentField);
			currentField = "";
		} else if (char === "\r" || char === "\n") {
			takeSlice(i);
			if (char === "\r" && text[i + 1] === "\n") {
				i += 1;
				sliceStart += 1;
			}
			currentRow.push(currentField);
			rows.push(currentRow);
			currentRow = [];
			currentField = "";
		}
	}
	takeSlice(text.length);

	if (currentField.length > 0 || currentRow.length > 0) {
		currentRow.push(currentField);
		rows.push(currentRow);
	}

	return rows.filter((row) => row.some((cell) => cell.trim().length > 0));
}

function normalizeHeader(header: string): string {
	return header.trim().toLowerCase().replaceAll("_", " ");
}

function findColumnIndex(headers: string[], candidates: string[]): number {
	for (const candidate of candidates) {
		const idx = headers.indexOf(candidate);
		if (idx !== -1) {
			return idx;
		}
	}
	return -1;
}

function normalizeSetType(raw: string | undefined): SetType {
	const value = (raw ?? "").trim().toUpperCase();
	if (value === "WARMUP" || value === "WARM UP" || value === "W") {
		return "WARMUP";
	}
	if (value === "DROPSET" || value === "DROP SET" || value === "D") {
		return "DROPSET";
	}
	if (value === "FAILURE" || value === "F") {
		return "FAILURE";
	}
	return "NORMAL";
}

function parseDurationMinutes(raw: string | undefined): number | null {
	if (!raw) {
		return null;
	}
	const trimmed = raw.trim().toLowerCase();
	if (!trimmed) {
		return null;
	}
	if (/^\d+(\.\d+)?$/.test(trimmed)) {
		return Math.round(Number(trimmed));
	}
	const hoursMatch = trimmed.match(/(\d+)\s*h/);
	const minsMatch = trimmed.match(/(\d+)\s*m/);
	if (hoursMatch || minsMatch) {
		const hours = hoursMatch ? Number(hoursMatch[1]) : 0;
		const mins = minsMatch ? Number(minsMatch[1]) : 0;
		return hours * 60 + mins;
	}
	return null;
}

function parseOptionalNumber(raw: string | undefined): number | null {
	if (!raw) {
		return null;
	}
	const trimmed = raw.trim();
	if (!trimmed) {
		return null;
	}
	const parsed = Number(trimmed);
	return Number.isFinite(parsed) ? parsed : null;
}

function parseNonNegative(raw: string | undefined): number {
	return Math.max(parseOptionalNumber(raw) ?? 0, 0);
}

function parseRpe(raw: string | undefined): number | null {
	const rpe = parseOptionalNumber(raw);
	return rpe !== null && rpe >= 1 && rpe <= 10 ? rpe : null;
}

/** Blank unless the value is above 0 and the unit is lb or kg. */
function parseCsvBodyWeight(
	rawValue: string | undefined,
	unit: string,
): BodyWeight {
	const bodyWeight = parseOptionalNumber(rawValue);
	return bodyWeight !== null && bodyWeight > 0 && isMassUnit(unit)
		? { bodyWeight, bodyWeightUnit: unit }
		: NO_BODY_WEIGHT;
}

function parseDateValue(raw: string): Date {
	const parsed = new Date(raw);
	return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

/** The end of a session, or null when it is past the last date a `Date` can hold. */
function computeEndTime(
	startTime: Date,
	durationMinutes: number,
): string | null {
	const endTime = new Date(startTime.getTime() + durationMinutes * 60_000);
	return Number.isNaN(endTime.getTime()) ? null : endTime.toISOString();
}

/** Reads OpenFit's own CSV files, and those of Strong and Hevy. Fills only `sessions`. */
export function parseCsv(csvText: string): OpenFitExport {
	const rows = parseCsvRows(csvText);
	if (rows.length < 2) {
		throw new DataImportError(
			"CSV file must include a header row and at least one set",
		);
	}

	const headers = rows[0].map(normalizeHeader);

	// A column the file doesn't have is -1, which reads as undefined in every row.
	const exerciseCol = findColumnIndex(headers, [
		"exercise",
		"exercise name",
		"exercise title",
	]);
	if (exerciseCol === -1) {
		throw new DataImportError(
			'CSV header is missing a required "Exercise" or "Exercise Name" column',
		);
	}

	const dateCol = findColumnIndex(headers, ["date", "start time"]);
	const workoutNameCol = findColumnIndex(headers, [
		"workout name",
		"title",
		"session",
		"session name",
	]);
	const durationCol = findColumnIndex(headers, [
		"duration (min)",
		"duration",
		"workout duration",
	]);
	const setTypeCol = findColumnIndex(headers, ["set type"]);
	const weightCol = findColumnIndex(headers, [
		"weight",
		"weight (lb)",
		"weight (lbs)",
		"weight (kg)",
		"weight lbs",
		"weight kg",
	]);
	const weightUnitCol = findColumnIndex(headers, ["weight unit"]);
	const repsCol = findColumnIndex(headers, ["reps", "repetitions"]);
	const repUnitCol = findColumnIndex(headers, ["rep unit", "repetition unit"]);
	const rpeCol = findColumnIndex(headers, ["rpe"]);
	const restCol = findColumnIndex(headers, [
		"rest (s)",
		"rest",
		"rest time",
		"rest seconds",
	]);
	const notesCol = findColumnIndex(headers, [
		"notes",
		"workout notes",
		"set notes",
		"exercise notes",
	]);
	const bodyWeightCol = findColumnIndex(headers, ["body weight"]);
	const bodyWeightUnitCol = findColumnIndex(headers, ["body weight unit"]);

	// Infer weight unit from weight header if no explicit Weight Unit column exists
	let inferredWeightUnit: string | undefined;
	if (weightUnitCol === -1 && weightCol !== -1) {
		const weightHeader = headers[weightCol];
		if (weightHeader.includes("kg")) {
			inferredWeightUnit = WEIGHT_UNIT.kg;
		} else if (weightHeader.includes("lb")) {
			inferredWeightUnit = WEIGHT_UNIT.lb;
		}
	}

	// For text columns only: an apostrophe in any other column isn't from an export.
	const readText = (row: string[], col: number) =>
		unprotectFormula(row[col] ?? "").trim();

	const sessions = new Map<string, ExportSession>();

	for (const row of rows.slice(1)) {
		const exerciseName = readText(row, exerciseCol);
		if (!exerciseName) {
			continue;
		}

		const rawDate = (row[dateCol] ?? "").trim();
		const name = readText(row, workoutNameCol) || "Imported Workout";
		const sessionKey = `${rawDate}::${name}`;

		let session = sessions.get(sessionKey);
		if (!session) {
			const startTime = parseDateValue(rawDate);
			session = {
				name,
				startTime: startTime.toISOString(),
				endTime: computeEndTime(
					startTime,
					parseDurationMinutes(row[durationCol]) ?? 0,
				),
				...NO_BODY_WEIGHT,
				setGroups: [],
			};
			sessions.set(sessionKey, session);
		}
		session.notes ||= readText(row, notesCol);
		if (session.bodyWeight === null) {
			Object.assign(
				session,
				parseCsvBodyWeight(
					row[bodyWeightCol],
					readText(row, bodyWeightUnitCol),
				),
			);
		}

		const set: ExportSet = {
			exerciseName,
			type: normalizeSetType(row[setTypeCol]),
			reps: Math.round(parseNonNegative(row[repsCol])),
			repetitionUnit: readText(row, repUnitCol),
			weight: parseNonNegative(row[weightCol]),
			weightUnit: readText(row, weightUnitCol) || inferredWeightUnit,
			restTime: Math.round(parseNonNegative(row[restCol])),
			rpe: parseRpe(row[rpeCol]),
			completed: true,
		};

		const lastGroup = session.setGroups.at(-1);
		if (
			lastGroup?.sets[0]?.exerciseName.toLowerCase() ===
			exerciseName.toLowerCase()
		) {
			lastGroup.sets.push(set);
		} else {
			session.setGroups.push({ type: "NORMAL", sets: [set] });
		}
	}

	if (sessions.size === 0) {
		throw new DataImportError("No valid workout sets found in CSV file");
	}
	return {
		version: 1,
		gyms: [],
		customExercises: [],
		exerciseLoadTypes: [],
		routines: [],
		sessions: [...sessions.values()],
	};
}
