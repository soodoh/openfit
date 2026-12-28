import { exercises as oldCatalog } from "@/db/seedData/exercises";
import {
	CATALOG_KEY,
	type CatalogExercise,
	catalogExerciseSchema,
} from "./format";
import {
	CATALOG_LOOKUPS,
	type CatalogLookup,
	type CatalogLookups,
} from "./lookups";
import { normalizeName } from "./normalize-name";

/** A file of the `exercises/` folder, as read. */
export type ExerciseSource = { file: string; text: string };

export type CatalogCheck = {
	/** Sorted by key. Only to be used without `problems`. */
	exercises: CatalogExercise[];
	/** One line per broken rule, starting with the file to change. */
	problems: string[];
	/** Keys of the exercises that are still to get instructions. */
	missingInstructions: string[];
};

/** The only exercises that may have no muscles, by key. */
const NO_MUSCLES = new Set(["breathwork", "fishing", "meditation"]);

/** Categories whose exercises never have a force or mechanic. */
const NO_FORCE_CATEGORIES = new Set(["cardio", "mobility", "sports-classes"]);

/** Words that a name may have in lowercase, except as its first word. */
const SMALL_WORDS = new Set(["and", "the", "to"]);

/** Abbreviations that are the usual name, so allowed in names. */
const NAME_ABBREVIATIONS = new Set([
	"BMX",
	"EZ",
	"FTP",
	"GHD",
	"HIIT",
	"II",
	"IT",
	"IYT",
	"JM",
]);

/** Abbreviations to reject however they are capitalised. */
const BANNED_ABBREVIATIONS = new Set([
	"BB",
	"BSS",
	"BW",
	"DB",
	"KB",
	"OHP",
	"RDL",
]);

/** Last words that end in "s" and are right as they are. */
const NAMES_IN_S = new Set([
	"Aerobics",
	"Arts",
	"Biceps",
	"Elbows",
	"Gymnastics",
	"Knees",
	"Pilates",
	"Ropes",
	"Strides",
	"Tennis",
	"Triceps",
]);

const NAME_RULES: { pattern: RegExp; problem: (match: string[]) => string }[] =
	[
		{
			pattern: / - /,
			problem: () => 'must not have a " - " suffix',
		},
		{
			pattern: /\b(Pull|Push|Sit|Step|Chin|Muscle) ?Ups?\b/i,
			problem: ([, word]) => `must hyphenate "${titleCase(word)}-Up"`,
		},
		{
			pattern: /\bSingle ?(Arm|Leg)\b/i,
			problem: ([, limb]) => `must hyphenate "Single-${titleCase(limb)}"`,
		},
		{
			pattern: /\b(Close|Wide|Neutral|Reverse|Snatch) ?Grip\b/i,
			problem: ([, grip]) => `must hyphenate "${titleCase(grip)}-Grip"`,
		},
		{
			pattern:
				/\b(?:(?:One|1)[- ]?(?:Arm|Leg)|Single[- ]?(?:Arm|Leg)(?=(?:ed|ged)\b))/i,
			problem: () => 'must say "Single-Arm" or "Single-Leg"',
		},
		{
			pattern: /\b(?:Bi|Tri)cep\b/i,
			problem: () => 'must say "Biceps" or "Triceps"',
		},
		{
			pattern: /\bE-Z\b|\bEZ(?:-| Curl )Bar\b/i,
			problem: () => 'must say "EZ Bar"',
		},
		{ pattern: /\bFlye\b/i, problem: () => 'must say "Fly"' },
		{
			// "Overhead Press" is a movement, so there the equipment comes first.
			pattern:
				/\b(Barbell|Dumbbell|EZ Bar|Trap Bar|Cable|Smith Machine|Machine|Kettlebell|Band) (Incline|Decline|Seated|Standing|Lying|Bent-Over|Close-Grip|Reverse-Grip|Wide-Grip|Single-Arm|Single-Leg|Chest-Supported|Overhead(?! Press\b))\b/,
			problem: ([, equipment, modifier]) =>
				`must put "${modifier}" before the equipment, "${equipment}"`,
		},
	];

/** Phrases that instructions must not have, as reported and as matched. */
const BANNED_PHRASES: [string, RegExp][] = [
	["Tip:", /\btips? ?:/i],
	["Note:", /\bnotes? ?:/i],
	["starting position", /\bstarting[ -]positions?\b/i],
	[
		"recommended amount of repetitions",
		/\brecommended (?:amount|number) of rep(?:etition)?s\b/i,
	],
];

/**
 * This many words in a row that the old catalog has too are a copied phrase.
 * Fewer would catch setups there is one way to say, such as "lie on your back
 * with your knees bent and".
 */
const COPIED_PHRASE_WORDS = 10;

/** A whole sentence that the old catalog has too is copied from this length. */
const COPIED_SENTENCE_WORDS = 7;

function titleCase(word: string): string {
	return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function parseExercise(
	{ file, text }: ExerciseSource,
	problems: string[],
): CatalogExercise | undefined {
	if (!file.endsWith(".json")) {
		problems.push(`${file}: must be a .json file`);
		return undefined;
	}
	let content: unknown;
	try {
		content = JSON.parse(text);
	} catch (error) {
		problems.push(`${file}: is not valid JSON (${error})`);
		return undefined;
	}
	const result = catalogExerciseSchema.safeParse(content);
	if (!result.success) {
		for (const { path, message } of result.error.issues) {
			problems.push(
				[file, ...(path.length ? [path.join(".")] : []), message].join(": "),
			);
		}
		return undefined;
	}
	const expected = `${result.data.catalogKey}.json`;
	if (file !== expected) {
		problems.push(`${file}: must be named after its key, "${expected}"`);
	}
	return result.data;
}

function checkLookups(lookups: CatalogLookups): string[] {
	const problems: string[] = [];
	const check = (kind: string, entries: readonly CatalogLookup[]) => {
		const keys = new Set<string>();
		const names = new Set<string>();
		for (const { key, name } of entries) {
			if (!CATALOG_KEY.test(key)) {
				problems.push(`${kind} "${key}" has an invalid key`);
			}
			if (keys.has(key)) {
				problems.push(`${kind} "${key}" is listed twice`);
			}
			if (names.has(normalizeName(name))) {
				problems.push(`${kind} name "${name}" is used twice`);
			}
			keys.add(key);
			names.add(normalizeName(name));
		}
	};
	check("equipment", lookups.equipment);
	check("muscle", lookups.muscleGroups);
	check("category", lookups.categories);
	check("repetition unit", lookups.repetitionUnits);
	check("weight unit", lookups.weightUnits);

	const isEquipment = (key: string) =>
		lookups.equipment.some((entry) => entry.key === key);
	for (const { key, splitFrom } of lookups.equipment) {
		if (splitFrom && (splitFrom === key || !isEquipment(splitFrom))) {
			problems.push(
				`equipment "${key}" must be split from other, existing equipment`,
			);
		}
	}
	return problems.map((problem) => `lookups.ts: ${problem}`);
}

function checkLookupUse(
	exercise: CatalogExercise,
	lookups: CatalogLookups,
): string[] {
	const problems: string[] = [];
	const check = (
		kind: string,
		entries: readonly CatalogLookup[],
		key: string,
	) => {
		const entry = entries.find((candidate) => candidate.key === key);
		if (!entry) {
			problems.push(`unknown ${kind} "${key}"`);
		} else if (entry.retired && !exercise.retired) {
			problems.push(`${kind} "${key}" is retired`);
		}
	};
	check("category", lookups.categories, exercise.category);
	if (exercise.equipment !== null) {
		check("equipment", lookups.equipment, exercise.equipment);
	}
	for (const muscle of [
		...exercise.primaryMuscles,
		...exercise.secondaryMuscles,
	]) {
		check("muscle", lookups.muscleGroups, muscle);
	}
	return problems;
}

function checkName(name: string): string[] {
	if (!/^[A-Za-z0-9' -]+$/.test(name.replace("90/90", "90"))) {
		return [
			`name "${name}" must have only letters, digits, spaces, hyphens and straight apostrophes`,
		];
	}
	const problems: string[] = [];
	const words = name.split(/[ -]+/);
	if (
		words.some(
			(word, index) =>
				!/^[A-Z0-9]/.test(word) && !(index > 0 && SMALL_WORDS.has(word)),
		)
	) {
		problems.push("must be in Title Case");
	}
	for (const { pattern, problem } of NAME_RULES) {
		const match = name.match(pattern);
		if (match) {
			problems.push(problem(match));
		}
	}
	for (const word of words) {
		if (
			BANNED_ABBREVIATIONS.has(word.toUpperCase()) ||
			(/^[A-Z]{2,}$/.test(word) && !NAME_ABBREVIATIONS.has(word))
		) {
			problems.push(`must not use the abbreviation "${word}"`);
		}
	}
	const last = words.at(-1) ?? "";
	if (/[^s]s$/.test(last) && !NAMES_IN_S.has(last)) {
		problems.push("must be singular");
	}
	return problems.map((problem) => `name "${name}" ${problem}`);
}

function checkMuscles(exercise: CatalogExercise): string[] {
	const { primaryMuscles: primary, secondaryMuscles: secondary } = exercise;
	const all = [...primary, ...secondary];
	if (primary.length === 0) {
		return all.length === 0 && NO_MUSCLES.has(exercise.catalogKey)
			? []
			: ["must have a primary muscle"];
	}
	const problems = [
		...new Set(all.filter((muscle, index) => all.indexOf(muscle) !== index)),
	].map((muscle) => `muscle "${muscle}" is listed twice`);
	if (primary.length > 3) {
		problems.push("must have at most 3 primary muscles");
	}
	if (secondary.length > 4) {
		problems.push("must have at most 4 secondary muscles");
	}
	if (all.includes("full-body") && all.length > 1) {
		problems.push('"full-body" must be the only muscle, and primary');
	}
	if (primary.includes("cardio")) {
		if (primary.length > 1) {
			problems.push('"cardio" must be the only primary muscle');
		}
		if (secondary.length > 3) {
			problems.push('must have at most 3 secondary muscles next to "cardio"');
		}
	}
	return problems;
}

function checkForceAndMechanic(exercise: CatalogExercise): string[] {
	const { category, name, force, mechanic } = exercise;
	const isLoadedCarry = category === "strongman" && /\bCarry$/.test(name);
	if (NO_FORCE_CATEGORIES.has(category) || isLoadedCarry) {
		return force || mechanic ? ["must have no force or mechanic"] : [];
	}
	return force && mechanic ? [] : ["must have a force and a mechanic"];
}

function checkLinks(
	exercise: CatalogExercise,
	byKey: ReadonlyMap<string, CatalogExercise>,
): string[] {
	const problems: string[] = [];
	const resolveLink = (field: "trainingTypeOf" | "unassistedVersion") => {
		const key = exercise[field];
		if (key === null) {
			return undefined;
		}
		if (key === exercise.catalogKey) {
			problems.push(`${field} must be another exercise`);
			return undefined;
		}
		if (!byKey.has(key)) {
			problems.push(`${field} "${key}" is not an exercise`);
		}
		return byKey.get(key);
	};

	const parent = resolveLink("trainingTypeOf");
	if (parent?.trainingTypeOf) {
		problems.push(
			`trainingTypeOf "${parent.catalogKey}" is a training type itself`,
		);
	}
	const unassisted = resolveLink("unassistedVersion");
	if (exercise.unassistedVersion !== null && exercise.loadType !== "assisted") {
		problems.push("only an assisted exercise can have an unassistedVersion");
	}
	if (unassisted?.loadType === "assisted") {
		problems.push(
			`unassistedVersion "${unassisted.catalogKey}" is an assisted exercise`,
		);
	}
	return problems;
}

/** The words of a text as compared with other texts: no case or punctuation. */
function comparedWords(text: string): string[] {
	return (
		text
			.toLowerCase()
			.replace(/['’]/g, "")
			.match(/[\p{L}\p{N}]+/gu) ?? []
	);
}

/** Every part of a text that would be a copy if the old catalog has it too. */
function copyablePhrases(steps: readonly string[]): string[] {
	const text = steps.join(" ");
	const phrases = text
		.split(/(?<=[.!?]) /)
		.map(comparedWords)
		.filter((sentence) => sentence.length >= COPIED_SENTENCE_WORDS)
		.map((sentence) => sentence.join(" "));
	const words = comparedWords(text);
	for (let end = COPIED_PHRASE_WORDS; end <= words.length; end += 1) {
		phrases.push(words.slice(end - COPIED_PHRASE_WORDS, end).join(" "));
	}
	return phrases;
}

let oldPhrases: Set<string> | undefined;

function isOldPhrase(phrase: string): boolean {
	oldPhrases ??= new Set(
		oldCatalog.flatMap(({ instructions }) => copyablePhrases(instructions)),
	);
	return oldPhrases.has(phrase);
}

function checkInstructions(exercise: CatalogExercise): string[] {
	const { instructions: steps, noInstructionsReason: reason } = exercise;
	if (steps.length === 0) {
		return reason
			? []
			: [
					'empty instructions need a noInstructionsReason, "not-needed" or "missing"',
				];
	}
	const problems: string[] = [];
	if (reason) {
		problems.push(
			"noInstructionsReason must be null when there are instructions",
		);
	}
	if (steps.length < 2 || steps.length > 5) {
		problems.push(`instructions must have 2 to 5 steps, not ${steps.length}`);
	}
	const text = steps.join(" ");
	const wordCount = text
		.split(" ")
		.filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
	if (wordCount < 25 || wordCount > 90) {
		problems.push(`instructions must have 25 to 90 words, not ${wordCount}`);
	}
	for (const [phrase, pattern] of BANNED_PHRASES) {
		if (pattern.test(text)) {
			problems.push(`instructions must not say "${phrase}"`);
		}
	}
	const copied = copyablePhrases(steps).find(isOldPhrase);
	if (copied) {
		problems.push(`instructions share "${copied}" with the old catalog`);
	}
	return problems;
}

/**
 * Checks the whole catalog against the rules in `docs/exercise-catalog.md`. A
 * file that can't be read as an exercise stops the check there, because the
 * rules between exercises would then report links to it as broken.
 */
export function checkCatalog(
	files: readonly ExerciseSource[],
	lookups: CatalogLookups = CATALOG_LOOKUPS,
): CatalogCheck {
	const problems = checkLookups(lookups);
	const exercises = files
		.flatMap((source) => parseExercise(source, problems) ?? [])
		.sort((a, b) => (a.catalogKey < b.catalogKey ? -1 : 1));
	if (problems.length > 0) {
		return { exercises, problems, missingInstructions: [] };
	}

	const byKey = new Map(
		exercises.map((exercise) => [exercise.catalogKey, exercise]),
	);
	const byName = new Map<string, CatalogExercise>();
	for (const exercise of exercises) {
		const name = normalizeName(exercise.name);
		if (!byName.has(name)) {
			byName.set(name, exercise);
		}
	}
	const importDefaults = new Map<string, string>();
	const byText = new Map<string, string>();
	for (const exercise of exercises) {
		const report = (problem: string) =>
			problems.push(`${exercise.catalogKey}.json: ${problem}`);

		const named = byName.get(normalizeName(exercise.name));
		if (named && named !== exercise) {
			report(
				`name "${exercise.name}" is already the name of ${named.catalogKey}`,
			);
		}
		for (const problem of [
			...checkName(exercise.name),
			...checkLookupUse(exercise, lookups),
			...checkMuscles(exercise),
			...checkForceAndMechanic(exercise),
			...checkLinks(exercise, byKey),
			...checkInstructions(exercise),
		]) {
			report(problem);
		}

		const ownAliases = new Set<string>();
		for (const { alias, importDefault } of exercise.aliases) {
			const normalized = normalizeName(alias);
			const owner = byName.get(normalized);
			const otherDefault = importDefaults.get(normalized);
			if (!/[\p{L}\p{N}]/u.test(alias)) {
				report(`alias "${alias}" has no letters or digits`);
			} else if (owner === exercise) {
				report(`alias "${alias}" is not needed, because it matches the name`);
			} else if (owner) {
				report(`alias "${alias}" is the name of ${owner.catalogKey}`);
			} else if (ownAliases.has(normalized)) {
				report(`alias "${alias}" is listed twice`);
			} else if (importDefault && otherDefault) {
				report(
					`alias "${alias}" already has an import default, ${otherDefault}`,
				);
			} else if (importDefault) {
				importDefaults.set(normalized, exercise.catalogKey);
			}
			ownAliases.add(normalized);
		}

		if (exercise.instructions.length > 0) {
			const text = comparedWords(exercise.instructions.join(" ")).join(" ");
			const sameText = byText.get(text);
			if (sameText) {
				report(`instructions are the same as ${sameText}'s`);
			} else {
				byText.set(text, exercise.catalogKey);
			}
		}
	}
	return {
		exercises,
		problems,
		missingInstructions: exercises
			.filter(
				(exercise) =>
					!exercise.retired && exercise.noInstructionsReason === "missing",
			)
			.map((exercise) => exercise.catalogKey),
	};
}
