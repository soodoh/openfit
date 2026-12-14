import { array, boolean, literal, number, object, string, union } from "zod";
import type { SetGroupType, SetType } from "@/db/schema/workouts";
import { WEIGHT_UNIT } from "@/lib/units";

export const CSV_EXPORT_HEADERS = [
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
] as const;

export type CsvExportableSet = {
	order: number;
	type: string;
	weight: number;
	reps: number;
	restTime: number;
	rpe?: number | null;
	exercise?: { name: string } | null;
	weightUnit?: { name: string } | null;
	repetitionUnit?: { name: string } | null;
};

export type CsvExportableSetGroup = {
	order: number;
	sets: CsvExportableSet[];
};

export type CsvExportableSession = {
	name: string;
	startTime: Date | string;
	endTime?: Date | string | null;
	notes?: string | null;
	setGroups: CsvExportableSetGroup[];
};

export type NormalizedImportSet = {
	exerciseName: string;
	type: SetType;
	weight: number;
	weightUnit?: string;
	reps: number;
	repetitionUnit?: string;
	restTime: number;
	rpe?: number | null;
	completed: boolean;
};

export type NormalizedImportSetGroup = {
	type: SetGroupType;
	comment?: string | null;
	sets: NormalizedImportSet[];
};

export type NormalizedImportSession = {
	name: string;
	startTime: Date;
	endTime: Date | null;
	notes: string;
	impression: number | null;
	setGroups: NormalizedImportSetGroup[];
};

const exportSetTypeSchema = union([
	literal("NORMAL"),
	literal("WARMUP"),
	literal("DROPSET"),
	literal("FAILURE"),
]);

const exportSetGroupTypeSchema = union([
	literal("NORMAL"),
	literal("SUPERSET"),
]);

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

const exportSessionSchema = object({
	name: string().trim().min(1),
	notes: string().nullable().optional(),
	impression: number().int().min(1).max(5).nullable().optional(),
	startTime: string().trim().min(1),
	endTime: string().trim().nullable().optional(),
	setGroups: array(exportSetGroupSchema).optional().default([]),
});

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
	primaryMuscles: array(string().trim().min(1)).optional().default([]),
	secondaryMuscles: array(string().trim().min(1)).optional().default([]),
	instructions: array(string().trim().min(1)).optional().default([]),
});

const exportGymSchema = object({
	name: string().trim().min(1),
	equipment: array(string().trim().min(1)).optional().default([]),
});

export const openFitJsonExportSchema = object({
	version: literal(1),
	exportedAt: string().optional(),
	profile: object({
		theme: string().optional(),
		defaultWeightUnit: string().nullable().optional(),
		defaultRepetitionUnit: string().nullable().optional(),
	}).optional(),
	gyms: array(exportGymSchema).optional().default([]),
	customExercises: array(exportCustomExerciseSchema).optional().default([]),
	routines: array(exportRoutineSchema).optional().default([]),
	sessions: array(exportSessionSchema).optional().default([]),
});

export type OpenFitJsonExport = {
	version: 1;
	exportedAt?: string;
	profile?: {
		theme?: string;
		defaultWeightUnit?: string | null;
		defaultRepetitionUnit?: string | null;
	};
	gyms: Array<{
		name: string;
		equipment: string[];
	}>;
	customExercises: Array<{
		name: string;
		category?: string | null;
		level: "beginner" | "intermediate" | "expert";
		equipment?: string | null;
		force?: "push" | "pull" | "static" | null;
		mechanic?: "compound" | "isolation" | null;
		primaryMuscles: string[];
		secondaryMuscles: string[];
		instructions: string[];
	}>;
	routines: Array<{
		name: string;
		description?: string | null;
		days: Array<{
			description: string;
			weekdays: number[];
			setGroups: Array<{
				type: SetGroupType;
				comment?: string | null;
				sets: Array<{
					exerciseName: string;
					type: SetType;
					reps: number;
					repetitionUnit?: string | null;
					weight: number;
					weightUnit?: string | null;
					restTime: number;
					rpe?: number | null;
					completed: boolean;
				}>;
			}>;
		}>;
	}>;
	sessions: Array<{
		name: string;
		notes?: string | null;
		impression?: number | null;
		startTime: string;
		endTime?: string | null;
		setGroups: Array<{
			type: SetGroupType;
			comment?: string | null;
			sets: Array<{
				exerciseName: string;
				type: SetType;
				reps: number;
				repetitionUnit?: string | null;
				weight: number;
				weightUnit?: string | null;
				restTime: number;
				rpe?: number | null;
				completed: boolean;
			}>;
		}>;
	}>;
};

export function escapeCsvField(
	value: string | number | null | undefined,
): string {
	if (value === null || value === undefined) {
		return "";
	}
	const text = String(value);
	const safeText =
		typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
	if (/[",\n\r]/.test(safeText)) {
		return `"${safeText.replaceAll('"', '""')}"`;
	}
	return safeText;
}

function computeDurationMinutes(
	startTime: Date | string,
	endTime: Date | string | null | undefined,
): string {
	if (!endTime) {
		return "";
	}
	const startMs = new Date(startTime).getTime();
	const endMs = new Date(endTime).getTime();
	if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
		return "";
	}
	return String(Math.round((endMs - startMs) / 60_000));
}

export function formatSessionsToCsv(sessions: CsvExportableSession[]): string {
	const lines: string[] = [CSV_EXPORT_HEADERS.join(",")];

	for (const session of sessions) {
		const isoDate = new Date(session.startTime).toISOString();
		const durationMin = computeDurationMinutes(
			session.startTime,
			session.endTime,
		);
		const notes = session.notes ?? "";
		const sortedGroups = [...session.setGroups].sort(
			(a, b) => a.order - b.order,
		);

		for (const group of sortedGroups) {
			const sortedSets = [...group.sets].sort((a, b) => a.order - b.order);
			for (const [index, set] of sortedSets.entries()) {
				const row = [
					isoDate,
					session.name,
					durationMin,
					set.exercise?.name ?? "Unknown Exercise",
					index + 1,
					set.type,
					set.weight,
					set.weightUnit?.name ?? "",
					set.reps,
					set.repetitionUnit?.name ?? "",
					set.rpe ?? "",
					set.restTime,
					notes,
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

	for (let i = 0; i < text.length; i += 1) {
		const char = text[i];

		if (inQuotes) {
			if (char === '"') {
				if (text[i + 1] === '"') {
					currentField += '"';
					i += 1;
				} else {
					inQuotes = false;
				}
			} else {
				currentField += char;
			}
			continue;
		}

		if (char === '"') {
			inQuotes = true;
		} else if (char === ",") {
			currentRow.push(currentField);
			currentField = "";
		} else if (char === "\r") {
			if (text[i + 1] === "\n") {
				i += 1;
			}
			currentRow.push(currentField);
			rows.push(currentRow);
			currentRow = [];
			currentField = "";
		} else if (char === "\n") {
			currentRow.push(currentField);
			rows.push(currentRow);
			currentRow = [];
			currentField = "";
		} else {
			currentField += char;
		}
	}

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

function parseDateValue(raw: string | undefined): Date {
	if (raw?.trim()) {
		const parsed = new Date(raw.trim());
		if (!Number.isNaN(parsed.getTime())) {
			return parsed;
		}
	}
	return new Date();
}

export function parseWorkoutCsv(csvText: string): NormalizedImportSession[] {
	const rows = parseCsvRows(csvText);
	if (rows.length < 2) {
		throw new Error("CSV file must include a header row and at least one set");
	}

	const rawHeaders = rows[0];
	const headers = rawHeaders.map(normalizeHeader);

	const exerciseCol = findColumnIndex(headers, [
		"exercise",
		"exercise name",
		"exercise title",
	]);
	if (exerciseCol === -1) {
		throw new Error(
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

	const sessionMap = new Map<string, NormalizedImportSession>();

	for (const row of rows.slice(1)) {
		const exerciseName = (row[exerciseCol] ?? "").trim();
		if (!exerciseName) {
			continue;
		}

		const rawDate = dateCol !== -1 ? (row[dateCol] ?? "").trim() : "";
		const workoutName =
			(workoutNameCol !== -1 ? (row[workoutNameCol] ?? "").trim() : "") ||
			"Imported Workout";
		const sessionKey = `${rawDate}::${workoutName}`;

		let session = sessionMap.get(sessionKey);
		if (!session) {
			const startTime = parseDateValue(rawDate);
			const durationMins =
				durationCol !== -1 ? parseDurationMinutes(row[durationCol]) : null;
			const endTime =
				durationMins !== null
					? new Date(startTime.getTime() + durationMins * 60_000)
					: startTime;
			const notes = notesCol !== -1 ? (row[notesCol] ?? "").trim() : "";

			session = {
				name: workoutName,
				startTime,
				endTime,
				notes,
				impression: null,
				setGroups: [],
			};
			sessionMap.set(sessionKey, session);
		} else if (notesCol !== -1 && !session.notes) {
			const rowNotes = (row[notesCol] ?? "").trim();
			if (rowNotes) {
				session.notes = rowNotes;
			}
		}

		const parsedWeight =
			weightCol !== -1 ? parseOptionalNumber(row[weightCol]) : null;
		const weight =
			parsedWeight !== null && parsedWeight >= 0 ? parsedWeight : 0;

		const parsedReps =
			repsCol !== -1 ? parseOptionalNumber(row[repsCol]) : null;
		const reps =
			parsedReps !== null && parsedReps >= 0 ? Math.round(parsedReps) : 0;

		const parsedRpe = rpeCol !== -1 ? parseOptionalNumber(row[rpeCol]) : null;
		const rpe =
			parsedRpe !== null && parsedRpe >= 1 && parsedRpe <= 10
				? parsedRpe
				: null;

		const parsedRest =
			restCol !== -1 ? parseOptionalNumber(row[restCol]) : null;
		const restTime =
			parsedRest !== null && parsedRest >= 0 ? Math.round(parsedRest) : 0;

		const weightUnit =
			(weightUnitCol !== -1 ? (row[weightUnitCol] ?? "").trim() : "") ||
			inferredWeightUnit;
		const repetitionUnit =
			repUnitCol !== -1
				? (row[repUnitCol] ?? "").trim() || undefined
				: undefined;

		const setItem: NormalizedImportSet = {
			exerciseName,
			type: normalizeSetType(setTypeCol !== -1 ? row[setTypeCol] : undefined),
			weight,
			weightUnit: weightUnit || undefined,
			reps,
			repetitionUnit,
			restTime,
			rpe,
			completed: true,
		};

		const lastGroup = session.setGroups.at(-1);
		const lastExerciseName = lastGroup?.sets[0]?.exerciseName;
		if (
			lastGroup &&
			lastExerciseName &&
			lastExerciseName.toLowerCase() === exerciseName.toLowerCase()
		) {
			lastGroup.sets.push(setItem);
		} else {
			session.setGroups.push({
				type: "NORMAL",
				comment: null,
				sets: [setItem],
			});
		}
	}

	const result = Array.from(sessionMap.values());
	if (result.length === 0) {
		throw new Error("No valid workout sets found in CSV file");
	}
	return result;
}

export function parseOpenFitJsonExport(jsonText: string): OpenFitJsonExport {
	let parsed: unknown;
	try {
		parsed = JSON.parse(jsonText);
	} catch {
		throw new Error("Invalid JSON file");
	}

	const result = openFitJsonExportSchema.safeParse(parsed);
	if (!result.success) {
		const firstIssue = result.error.issues[0];
		const pathLabel =
			firstIssue && firstIssue.path.length > 0
				? `${firstIssue.path.join(".")}: `
				: "";
		throw new Error(
			`Invalid OpenFit export format (${pathLabel}${firstIssue?.message ?? "validation failed"})`,
		);
	}

	return result.data;
}
