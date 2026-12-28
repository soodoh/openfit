import { describe, expect, it } from "vitest";
import { checkCatalog } from "./checks";
import type { CatalogExercise } from "./format";
import { CATALOG_LOOKUPS } from "./lookups";

const PULL_UP: CatalogExercise = {
	catalogKey: "pull-up",
	name: "Pull-Up",
	category: "strength",
	equipment: "pull-up-bar",
	aliases: [{ alias: "Weighted Pull-Up", importDefault: true }],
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
		"Drive your elbows down until your chin clears the bar.",
		"Lower yourself under control until both arms are straight again.",
	],
	noInstructionsReason: null,
	unassistedVersion: null,
};

/** A valid exercise without instructions, named after its key. */
function exercise(
	catalogKey: string,
	overrides: Partial<CatalogExercise> = {},
): CatalogExercise {
	return {
		...PULL_UP,
		catalogKey,
		name: catalogKey.replace(/(^|-)([a-z])/g, (_, start, letter) =>
			`${start && " "}${letter}`.toUpperCase(),
		),
		aliases: [],
		instructions: [],
		noInstructionsReason: "missing",
		...overrides,
	};
}

const RUNNING = exercise("running", {
	category: "cardio",
	equipment: null,
	loadType: "external",
	primaryMuscles: ["cardio"],
	secondaryMuscles: ["quadriceps", "calves"],
	level: "beginner",
	force: null,
	mechanic: null,
	watch: {
		healthkit: "running",
		location: "outdoor",
		healthConnect: "RUNNING",
	},
});

function file(content: Record<string, unknown>) {
	return {
		file: `${content.catalogKey}.json`,
		text: JSON.stringify(content),
	};
}

function problemsOf(...exercises: CatalogExercise[]): string[] {
	return checkCatalog(exercises.map(file)).problems;
}

describe("valid content", () => {
	it("passes with no exercises at all", () => {
		expect(checkCatalog([])).toEqual({
			exercises: [],
			problems: [],
			missingInstructions: [],
		});
	});

	it("returns the exercises sorted by key, retired ones included", () => {
		const retired: CatalogExercise = { ...RUNNING, retired: true };
		expect(checkCatalog([file(retired), file(PULL_UP)])).toEqual({
			exercises: [PULL_UP, retired],
			problems: [],
			missingInstructions: [],
		});
	});
});

describe("structure", () => {
	it("rejects a file that is not JSON", () => {
		expect(
			checkCatalog([{ file: "pull-up.json", text: "{" }]).problems,
		).toEqual([expect.stringMatching(/^pull-up\.json: is not valid JSON/)]);
	});

	it("rejects a file that is not an exercise file", () => {
		expect(
			checkCatalog([{ ...file(PULL_UP), file: "pull-up.jsonc" }]).problems,
		).toEqual(["pull-up.jsonc: must be a .json file"]);
	});

	it("rejects a missing field and an unknown one", () => {
		const { level, ...rest } = PULL_UP;
		expect(
			checkCatalog([file({ ...rest, difficulty: level })]).problems,
		).toEqual([
			expect.stringMatching(/^pull-up\.json: level: /),
			expect.stringMatching(/^pull-up\.json: .*"difficulty"/),
		]);
	});

	it.each(["Pull-Up", "pull_up", "pull--up", "-pull-up", "pull up", ""])(
		"rejects the key %j",
		(catalogKey) => {
			expect(problemsOf({ ...PULL_UP, catalogKey })).toEqual([
				`${catalogKey}.json: catalogKey: must be lowercase words joined by single hyphens`,
			]);
		},
	);

	it("rejects a file that is not named after its key", () => {
		expect(
			checkCatalog([{ ...file(PULL_UP), file: "chin-up.json" }]).problems,
		).toEqual(['chin-up.json: must be named after its key, "pull-up.json"']);
	});

	it("rejects a level, force, mechanic or load type that doesn't exist", () => {
		expect(
			checkCatalog([
				file({
					...PULL_UP,
					level: "easy",
					force: "hinge",
					mechanic: "both",
					loadType: "none",
				}),
			]).problems,
		).toHaveLength(4);
	});

	it("rejects two names that differ only in case, hyphens and spaces", () => {
		expect(
			problemsOf(
				exercise("bench-press"),
				exercise("bench-press-2", { name: "Bench-Press" }),
			),
		).toEqual([
			'bench-press-2.json: name "Bench-Press" is already the name of bench-press',
		]);
	});

	it("keeps the name of a retired exercise taken", () => {
		expect(
			problemsOf(
				exercise("bench-press", { retired: true }),
				exercise("bench-press-2", { name: "Bench Press" }),
			),
		).toHaveLength(1);
	});

	it("rejects unknown equipment, muscles and categories", () => {
		expect(
			problemsOf({
				...PULL_UP,
				equipment: "body-only",
				category: "stretching",
				primaryMuscles: ["middle-back"],
				secondaryMuscles: ["obliques"],
			}),
		).toEqual([
			'pull-up.json: unknown category "stretching"',
			'pull-up.json: unknown equipment "body-only"',
			'pull-up.json: unknown muscle "middle-back"',
			'pull-up.json: unknown muscle "obliques"',
		]);
	});
});

describe("lookups", () => {
	const lookupProblems = (
		equipment: (typeof CATALOG_LOOKUPS)["equipment"],
		files = [] as ReturnType<typeof file>[],
	) => checkCatalog(files, { ...CATALOG_LOOKUPS, equipment }).problems;

	it("accepts retired equipment and equipment split from another", () => {
		expect(
			lookupProblems([
				{ key: "machine", name: "Machine", retired: true },
				{ key: "leg-machine", name: "Leg Machine", splitFrom: "machine" },
			]),
		).toEqual([]);
	});

	it("rejects invalid and repeated keys and names", () => {
		expect(
			lookupProblems([
				{ key: "Machine", name: "Machine" },
				{ key: "cable", name: "Cable" },
				{ key: "cable", name: "cable" },
			]),
		).toEqual([
			'lookups.ts: equipment "Machine" has an invalid key',
			'lookups.ts: equipment "cable" is listed twice',
			'lookups.ts: equipment name "cable" is used twice',
		]);
	});

	it("rejects a split from itself or from unknown equipment", () => {
		expect(
			lookupProblems([
				{ key: "cable", name: "Cable", splitFrom: "cable" },
				{ key: "machine", name: "Machine", splitFrom: "machines" },
			]),
		).toEqual([
			'lookups.ts: equipment "cable" must be split from other, existing equipment',
			'lookups.ts: equipment "machine" must be split from other, existing equipment',
		]);
	});

	it("lets only retired exercises use a retired entry", () => {
		const equipment = [
			{ key: "pull-up-bar", name: "Pull-Up Bar", retired: true } as const,
		];
		expect(lookupProblems(equipment, [file(PULL_UP)])).toEqual([
			'pull-up.json: equipment "pull-up-bar" is retired',
		]);
		expect(
			lookupProblems(equipment, [file({ ...PULL_UP, retired: true })]),
		).toEqual([]);
	});
});

describe("names", () => {
	const nameProblems = (name: string) => problemsOf({ ...PULL_UP, name });

	it.each([
		"Barbell Overhead Press",
		"Behind-the-Neck Barbell Press",
		"Captain's Chair Knee Raise",
		"Clean and Jerk",
		"90/90 Hip Switch",
		"Barbell 21s Curl",
		"EZ Bar Curl",
		"Single-Leg Leg Press",
		"Knees to Elbows",
		"CrossFit",
		"HIIT",
		"Battle Ropes",
		"Dance Fitness",
	])("accepts %s", (name) => {
		expect(nameProblems(name)).toEqual([]);
	});

	it.each([
		["Barbell bench Press", "must be in Title Case"],
		["the Hundred", "must be in Title Case"],
		["DB Bench Press", 'must not use the abbreviation "DB"'],
		["Barbell RDL", 'must not use the abbreviation "RDL"'],
		["Db Bench Press", 'must not use the abbreviation "Db"'],
		["Squat (Barbell)", "must have only"],
		["Squat, Barbell", "must have only"],
		["Pull-Up/Chin-Up", "must have only"],
		["Farmer’s Carry", "must have only"],
		["Bench Press - Close-Grip", 'must not have a " - " suffix'],
		["Pull Up", 'must hyphenate "Pull-Up"'],
		["Pushup", 'must hyphenate "Push-Up"'],
		["Single Arm Cable Row", 'must hyphenate "Single-Arm"'],
		["Close Grip Barbell Bench Press", 'must hyphenate "Close-Grip"'],
		["One-Arm Cable Row", 'must say "Single-Arm" or "Single-Leg"'],
		["1-Arm Cable Row", 'must say "Single-Arm" or "Single-Leg"'],
		["One-Legged Squat", 'must say "Single-Arm" or "Single-Leg"'],
		["Single-Legged Squat", 'must say "Single-Arm" or "Single-Leg"'],
		["Cable Tricep Pushdown", 'must say "Biceps" or "Triceps"'],
		["EZ Curl Bar Curl", 'must say "EZ Bar"'],
		["E-Z Bar Curl", 'must say "EZ Bar"'],
		["Dumbbell Flyes", "must be singular"],
		["Walking Lunges", "must be singular"],
		["Weighted Pull-Ups", "must be singular"],
		["Triceps Pushdowns", "must be singular"],
		["Dumbbell Flye", 'must say "Fly"'],
		[
			"Dumbbell Incline Bench Press",
			'must put "Incline" before the equipment, "Dumbbell"',
		],
	])("rejects %s", (name, problem) => {
		expect(nameProblems(name)).toEqual([
			expect.stringContaining(`pull-up.json: name "${name}" ${problem}`),
		]);
	});
});

describe("aliases", () => {
	const alias = (name: string, importDefault = false) => ({
		alias: name,
		importDefault,
	});

	it("accepts an alias shared by several exercises with one import default", () => {
		expect(
			problemsOf(
				exercise("barbell-romanian-deadlift", {
					aliases: [alias("RDL", true)],
				}),
				exercise("dumbbell-romanian-deadlift", { aliases: [alias("rdl")] }),
			),
		).toEqual([]);
	});

	it("rejects a second import default for the same normalized alias", () => {
		expect(
			problemsOf(
				exercise("barbell-hack-squat", {
					aliases: [alias("Hack Squat", true)],
				}),
				exercise("machine-hack-squat", {
					aliases: [alias("hack-squat", true)],
				}),
			),
		).toEqual([
			'machine-hack-squat.json: alias "hack-squat" already has an import default, barbell-hack-squat',
		]);
	});

	it("rejects an alias that is another exercise's name, whichever comes first", () => {
		expect(
			problemsOf(
				exercise("chin-up", { name: "Chin-Up", aliases: [alias("pullup")] }),
				exercise("dip", { aliases: [alias("CHIN UP")] }),
				PULL_UP,
			),
		).toEqual([
			'chin-up.json: alias "pullup" is the name of pull-up',
			'dip.json: alias "CHIN UP" is the name of chin-up',
		]);
	});

	it("rejects an alias that only repeats the exercise's own name", () => {
		expect(problemsOf({ ...PULL_UP, aliases: [alias("Pullup")] })).toEqual([
			'pull-up.json: alias "Pullup" is not needed, because it matches the name',
		]);
	});

	it("rejects an alias listed twice on one exercise", () => {
		expect(
			problemsOf({
				...PULL_UP,
				aliases: [alias("Pull Over"), alias("pullover")],
			}),
		).toEqual(['pull-up.json: alias "pullover" is listed twice']);
	});

	it("rejects an alias of only hyphens, which would match everything", () => {
		expect(problemsOf({ ...PULL_UP, aliases: [alias("-")] })).toEqual([
			'pull-up.json: alias "-" has no letters or digits',
		]);
	});
});

describe("muscles", () => {
	const muscleProblems = (primary: string[], secondary: string[] = []) =>
		problemsOf({
			...PULL_UP,
			primaryMuscles: primary,
			secondaryMuscles: secondary,
		});

	it("accepts three primary and four secondary muscles", () => {
		expect(
			muscleProblems(
				["glutes", "hamstrings", "lower-back"],
				["quadriceps", "traps", "forearms", "lats"],
			),
		).toEqual([]);
	});

	it("rejects no primary muscle", () => {
		expect(muscleProblems([])).toEqual([
			"pull-up.json: must have a primary muscle",
		]);
	});

	it("lets the named exceptions have no muscles, but not only secondary ones", () => {
		const meditation = exercise("meditation", {
			category: "sports-classes",
			equipment: null,
			force: null,
			mechanic: null,
			primaryMuscles: [],
			secondaryMuscles: [],
		});
		expect(problemsOf(meditation)).toEqual([]);
		expect(
			problemsOf({ ...meditation, secondaryMuscles: ["abdominals"] }),
		).toEqual(["meditation.json: must have a primary muscle"]);
	});

	it("rejects a fourth primary and a fifth secondary muscle", () => {
		expect(
			muscleProblems(
				["glutes", "hamstrings", "lower-back", "quadriceps"],
				["traps", "forearms", "lats", "calves", "biceps"],
			),
		).toEqual([
			"pull-up.json: must have at most 3 primary muscles",
			"pull-up.json: must have at most 4 secondary muscles",
		]);
	});

	it("rejects a muscle listed twice, in one role or in both", () => {
		expect(muscleProblems(["lats", "lats"])).toEqual([
			'pull-up.json: muscle "lats" is listed twice',
		]);
		expect(muscleProblems(["lats"], ["lats"])).toEqual([
			'pull-up.json: muscle "lats" is listed twice',
		]);
	});

	it.each([
		[["full-body", "lats"], []],
		[["full-body"], ["lats"]],
		[["lats"], ["full-body"]],
	])(
		"rejects Full Body next to another muscle: %j and %j",
		(primary, secondary) => {
			expect(muscleProblems(primary, secondary)).toEqual([
				'pull-up.json: "full-body" must be the only muscle, and primary',
			]);
		},
	);

	it("rejects Cardio with another primary or more than three secondary muscles", () => {
		expect(
			problemsOf({
				...RUNNING,
				primaryMuscles: ["cardio", "quadriceps"],
				secondaryMuscles: [],
			}),
		).toEqual(['running.json: "cardio" must be the only primary muscle']);
		expect(
			problemsOf({
				...RUNNING,
				secondaryMuscles: ["quadriceps", "calves", "glutes", "hamstrings"],
			}),
		).toEqual([
			'running.json: must have at most 3 secondary muscles next to "cardio"',
		]);
	});
});

describe("force and mechanic", () => {
	const carry = exercise("suitcase-carry", {
		category: "strongman",
		force: null,
		mechanic: null,
	});

	it("accepts none for cardio, mobility, sports and loaded carries", () => {
		const none = { equipment: null, force: null, mechanic: null };
		expect(
			problemsOf(
				RUNNING,
				carry,
				exercise("childs-pose", { ...none, category: "mobility" }),
				exercise("tennis", { ...none, category: "sports-classes" }),
			),
		).toEqual([]);
	});

	it("rejects either one on those", () => {
		expect(
			problemsOf(
				{ ...RUNNING, force: "push" },
				{ ...carry, mechanic: "compound" },
			),
		).toEqual([
			"running.json: must have no force or mechanic",
			"suitcase-carry.json: must have no force or mechanic",
		]);
	});

	it.each([
		"strength",
		"powerlifting",
		"olympic-weightlifting",
		"plyometrics",
		"strongman",
	])("rejects a %s exercise without them, holds included", (category) => {
		expect(problemsOf({ ...PULL_UP, category, force: null })).toEqual([
			"pull-up.json: must have a force and a mechanic",
		]);
		expect(
			problemsOf({ ...PULL_UP, category, force: "static", mechanic: null }),
		).toEqual(["pull-up.json: must have a force and a mechanic"]);
	});
});

describe("links", () => {
	const assisted = exercise("band-assisted-pull-up", {
		name: "Band-Assisted Pull-Up",
		loadType: "assisted",
		unassistedVersion: "pull-up",
	});
	const tempoRun: CatalogExercise = {
		...RUNNING,
		catalogKey: "tempo-run",
		name: "Tempo Run",
		trainingTypeOf: "running",
	};

	it("accepts links to real, different exercises", () => {
		expect(problemsOf(PULL_UP, assisted, RUNNING, tempoRun)).toEqual([]);
	});

	it("rejects links to an unknown exercise", () => {
		expect(problemsOf(assisted, tempoRun)).toEqual([
			'band-assisted-pull-up.json: unassistedVersion "pull-up" is not an exercise',
			'tempo-run.json: trainingTypeOf "running" is not an exercise',
		]);
	});

	it("rejects links to the exercise itself", () => {
		expect(
			problemsOf(
				{ ...assisted, unassistedVersion: "band-assisted-pull-up" },
				{ ...tempoRun, trainingTypeOf: "tempo-run" },
			),
		).toEqual([
			"band-assisted-pull-up.json: unassistedVersion must be another exercise",
			"tempo-run.json: trainingTypeOf must be another exercise",
		]);
	});

	it("rejects an unassisted version on an exercise that isn't assisted", () => {
		expect(problemsOf(PULL_UP, { ...assisted, loadType: "external" })).toEqual([
			"band-assisted-pull-up.json: only an assisted exercise can have an unassistedVersion",
		]);
	});

	it("rejects an unassisted version that is assisted itself", () => {
		expect(
			problemsOf(
				PULL_UP,
				assisted,
				exercise("machine-assisted-pull-up", {
					name: "Machine-Assisted Pull-Up",
					loadType: "assisted",
					unassistedVersion: "band-assisted-pull-up",
				}),
			),
		).toEqual([
			'machine-assisted-pull-up.json: unassistedVersion "band-assisted-pull-up" is an assisted exercise',
		]);
	});

	it("rejects a training type of another training type", () => {
		expect(
			problemsOf(RUNNING, tempoRun, {
				...tempoRun,
				catalogKey: "long-run",
				name: "Long Run",
				trainingTypeOf: "tempo-run",
			}),
		).toEqual([
			'long-run.json: trainingTypeOf "tempo-run" is a training type itself',
		]);
	});
});

describe("instructions", () => {
	const words = (count: number, word = "lift") =>
		Array.from({ length: count }, () => word).join(" ");
	const textProblems = (...instructions: string[]) =>
		problemsOf({ ...PULL_UP, instructions });

	it("accepts 2 steps of 25 words and 5 steps of 90", () => {
		expect(textProblems(words(12), words(13))).toEqual([]);
		expect(textProblems(...Array(5).fill(words(18)))).toEqual([]);
	});

	it("rejects 1 step and 6 steps", () => {
		expect(textProblems(words(30))).toEqual([
			"pull-up.json: instructions must have 2 to 5 steps, not 1",
		]);
		expect(textProblems(...Array(6).fill(words(5)))).toEqual([
			"pull-up.json: instructions must have 2 to 5 steps, not 6",
		]);
	});

	it("rejects 24 and 91 words, not counting a lone dash as one", () => {
		expect(textProblems(words(12), `${words(6)} – ${words(6)}`)).toEqual([
			"pull-up.json: instructions must have 25 to 90 words, not 24",
		]);
		expect(textProblems(words(45), words(46))).toEqual([
			"pull-up.json: instructions must have 25 to 90 words, not 91",
		]);
	});

	it("rejects an empty step", () => {
		expect(textProblems(words(30), "")).toEqual([
			expect.stringMatching(/^pull-up\.json: instructions\.1: /),
		]);
	});

	it.each([
		["Tip: keep your back flat.", "Tip:"],
		["Tip : keep your back flat.", "Tip:"],
		["NOTE: keep your back flat.", "Note:"],
		["This is your Starting Position.", "starting position"],
		["Return to the starting-position.", "starting position"],
		[
			"Do the recommended amount of repetitions.",
			"recommended amount of repetitions",
		],
	])("rejects the phrase in %j", (step, phrase) => {
		expect(textProblems(words(25), step)).toEqual([
			`pull-up.json: instructions must not say "${phrase}"`,
		]);
	});

	it("rejects a text another exercise has, whatever its punctuation", () => {
		expect(
			problemsOf(PULL_UP, {
				...PULL_UP,
				catalogKey: "ring-pull-up",
				name: "Ring Pull-Up",
				aliases: [],
				instructions: PULL_UP.instructions.map((step) =>
					step.toUpperCase().replace(".", "!"),
				),
			}),
		).toEqual(["ring-pull-up.json: instructions are the same as pull-up's"]);
	});

	it("rejects a long phrase from the old catalog, whatever its punctuation", () => {
		// From "3/4 Sit-Up" in the old catalog.
		expect(
			textProblems(
				words(25),
				"Now flex your hips, and spine, to raise your torso toward the knees.",
			),
		).toEqual([
			'pull-up.json: instructions share "flex your hips and spine to raise your torso toward" with the old catalog',
		]);
	});

	it("rejects a shorter sentence copied whole from the old catalog", () => {
		// From "3/4 Sit-Up" in the old catalog.
		expect(
			textProblems(
				words(25),
				"Find a mat. Lie down on the floor, and secure your feet.",
			),
		).toEqual([
			'pull-up.json: instructions share "lie down on the floor and secure your feet" with the old catalog',
		]);
	});

	it("accepts a common setup that the old catalog words the same way", () => {
		expect(
			textProblems(
				"Lie on your back with your knees bent and your feet flat on the floor.",
				"Push through your heels to lift your hips, then lower them slowly.",
			),
		).toEqual([]);
	});

	it("rejects empty instructions without a reason", () => {
		expect(
			problemsOf(exercise("squat", { noInstructionsReason: null })),
		).toEqual([
			'squat.json: empty instructions need a noInstructionsReason, "not-needed" or "missing"',
		]);
	});

	it("rejects a reason next to instructions", () => {
		expect(problemsOf({ ...PULL_UP, noInstructionsReason: "missing" })).toEqual(
			[
				"pull-up.json: noInstructionsReason must be null when there are instructions",
			],
		);
	});

	it("lists the exercises whose instructions are missing", () => {
		expect(
			checkCatalog(
				[
					PULL_UP,
					exercise("squat"),
					exercise("dip"),
					exercise("lunge", { retired: true }),
					{ ...RUNNING, noInstructionsReason: "not-needed" as const },
				].map(file),
			),
		).toMatchObject({ problems: [], missingInstructions: ["dip", "squat"] });
	});
});
