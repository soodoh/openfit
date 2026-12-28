import { and, asc, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";
import { createCatalog } from "@/test/catalog";
import { database } from "@/test/db-mock";
import type { Catalog } from "./format";

vi.mock("@/db", () => import("@/test/db-mock"));

import { syncCatalog } from "./sync";

const LOOKUP_TYPES = [
	"equipment",
	"muscleGroups",
	"categories",
	"repetitionUnits",
	"weightUnits",
] as const;
type LookupType = (typeof LOOKUP_TYPES)[number];

const { db, sqlite } = database;

/** Syncs a made-up catalog that has only the given lookups. */
function sync(lookups: Partial<Catalog>): void {
	syncCatalog(createCatalog(lookups));
}

/** Every row of a lookup table by name, without the dates. */
function saved(type: LookupType) {
	const table = schema[type];
	return db
		.select()
		.from(table)
		.orderBy(asc(table.name))
		.all()
		.map(({ id, name, catalogKey, retiredAt }) => ({
			id,
			name,
			key: catalogKey,
			retired: retiredAt !== null,
		}));
}

/** The id of the built-in row with this key. */
function idOf(type: LookupType, key: string): string {
	const row = saved(type).find((each) => each.key === key);
	if (!row) {
		throw new Error(`No ${type} row has the key "${key}"`);
	}
	return row.id;
}

/** A row an administrator added. */
function addOwn(type: LookupType, id: string, name: string): void {
	db.insert(schema[type]).values({ id, name }).run();
}

/** How many rows this connection has ever written. */
function rowsWritten(): number {
	const { changes } = sqlite
		.prepare("select total_changes() as changes")
		.get() as { changes: number };
	return changes;
}

function addUser(): void {
	db.insert(schema.users)
		.values({ id: "user", name: "User", email: "user@example.com" })
		.run();
}

function addGym(id: string, equipmentIds: string[]): void {
	db.insert(schema.gyms).values({ id, userId: "user", name: id }).run();
	for (const equipmentId of equipmentIds) {
		db.insert(schema.gymEquipment)
			.values({ id: `${id} ${equipmentId}`, gymId: id, equipmentId })
			.run();
	}
}

/** The keys of a gym's equipment, or the names of what is not built in. */
function gymEquipment(gymId: string): string[] {
	return db
		.select({
			key: schema.equipment.catalogKey,
			name: schema.equipment.name,
		})
		.from(schema.gymEquipment)
		.innerJoin(
			schema.equipment,
			eq(schema.equipment.id, schema.gymEquipment.equipmentId),
		)
		.where(eq(schema.gymEquipment.gymId, gymId))
		.all()
		.map(({ key, name }) => key ?? name)
		.sort();
}

function removeFromGym(gymId: string, key: string): void {
	db.delete(schema.gymEquipment)
		.where(
			and(
				eq(schema.gymEquipment.gymId, gymId),
				eq(schema.gymEquipment.equipmentId, idOf("equipment", key)),
			),
		)
		.run();
}

/** An exercise, in a category of its own unless one is given. */
function addExercise(
	id: string,
	{
		categoryId,
		equipmentId,
		primary = [],
		secondary = [],
	}: {
		categoryId?: string;
		equipmentId?: string;
		primary?: string[];
		secondary?: string[];
	} = {},
): void {
	if (!categoryId) {
		addOwn("categories", `${id} category`, `${id} category`);
	}
	db.insert(schema.exercises)
		.values({
			id,
			name: id,
			categoryId: categoryId ?? `${id} category`,
			equipmentId,
		})
		.run();
	for (const muscleGroupId of primary) {
		db.insert(schema.exercisePrimaryMuscles)
			.values({ id: `${id} ${muscleGroupId}`, exerciseId: id, muscleGroupId })
			.run();
	}
	for (const muscleGroupId of secondary) {
		db.insert(schema.exerciseSecondaryMuscles)
			.values({ id: `${id} ${muscleGroupId}`, exerciseId: id, muscleGroupId })
			.run();
	}
}

/** A logged set of a new exercise, with units of its own unless given. */
function addSet({
	repetitionUnitId = "own reps",
	weightUnitId = "own weight",
}: {
	repetitionUnitId?: string;
	weightUnitId?: string;
}): void {
	db.insert(schema.repetitionUnits)
		.values({ id: "own reps", name: "own reps" })
		.run();
	db.insert(schema.weightUnits)
		.values({ id: "own weight", name: "own weight" })
		.run();
	addExercise("Lift");
	db.insert(schema.workoutSessions)
		.values({
			id: "session",
			userId: "user",
			name: "Workout",
			startTime: new Date(0),
		})
		.run();
	db.insert(schema.workoutSetGroups)
		.values({ id: "group", userId: "user", sessionId: "session", order: 0 })
		.run();
	db.insert(schema.workoutSets)
		.values({
			id: "set",
			userId: "user",
			setGroupId: "group",
			exerciseId: "Lift",
			order: 0,
			repetitionUnitId,
			weightUnitId,
		})
		.run();
}

function addProfile(
	defaults: Partial<typeof schema.userProfiles.$inferInsert>,
): void {
	db.insert(schema.userProfiles)
		.values({ id: "profile", userId: "user", ...defaults })
		.run();
}

beforeEach(() => {
	database.reset();
	addUser();
});
afterAll(() => database.close());

describe.each(LOOKUP_TYPES)("syncing %s", (type) => {
	it("creates the missing ones", () => {
		sync({ [type]: [{ key: "first", name: "First" }] });
		const id = idOf(type, "first");

		sync({
			[type]: [
				{ key: "first", name: "First" },
				{ key: "second", name: "Second" },
			],
		});

		expect(saved(type)).toEqual([
			{ id, name: "First", key: "first", retired: false },
			{
				id: expect.any(String),
				name: "Second",
				key: "second",
				retired: false,
			},
		]);
	});

	it("renames by key, and lets two names swap places", () => {
		sync({
			[type]: [
				{ key: "first", name: "First" },
				{ key: "second", name: "Second" },
				{ key: "third", name: "Third" },
			],
		});
		const first = idOf(type, "first");
		const second = idOf(type, "second");
		const third = idOf(type, "third");

		sync({
			[type]: [
				{ key: "first", name: "Second" },
				{ key: "second", name: "First" },
				{ key: "third", name: "Last" },
			],
		});

		expect(saved(type)).toEqual([
			{ id: second, name: "First", key: "second", retired: false },
			{ id: third, name: "Last", key: "third", retired: false },
			{ id: first, name: "Second", key: "first", retired: false },
		]);
	});

	it("makes an administrator's own one of that name the built-in one", () => {
		addOwn(type, "own", "FIRST");
		addOwn(type, "other", "Mine");

		sync({ [type]: [{ key: "first", name: "First" }] });

		expect(saved(type)).toEqual([
			{ id: "own", name: "First", key: "first", retired: false },
			{ id: "other", name: "Mine", key: null, retired: false },
		]);
	});

	it("removes a retired one that nothing uses, and brings it back", () => {
		sync({ [type]: [{ key: "first", name: "First" }] });

		sync({ [type]: [{ key: "first", name: "First", retired: true }] });
		expect(saved(type)).toEqual([]);

		sync({ [type]: [{ key: "first", name: "First" }] });
		expect(saved(type)).toMatchObject([
			{ name: "First", key: "first", retired: false },
		]);
	});

	it("leaves one alone that the catalog no longer mentions", () => {
		sync({ [type]: [{ key: "first", name: "First" }] });
		const before = saved(type);

		sync({ [type]: [{ key: "second", name: "Second" }] });

		expect(saved(type)).toEqual([
			...before,
			expect.objectContaining({ key: "second" }),
		]);
	});
});

it("writes nothing on a second run", () => {
	const lookups: Partial<Catalog> = {
		equipment: [
			{ key: "barbell", name: "Barbell" },
			{ key: "trap-bar", name: "Trap Bar", splitFrom: "barbell" },
			{ key: "sled", name: "Sled", retired: true },
			{ key: "bench", name: "Bench", retired: true },
		],
		muscleGroups: [{ key: "lats", name: "Lats" }],
		categories: [{ key: "strength", name: "Strength" }],
		repetitionUnits: [{ key: "seconds", name: "Seconds" }],
		weightUnits: [{ key: "kg", name: "kg" }],
	};
	sync({ equipment: [{ key: "sled", name: "Sled" }] });
	addGym("Garage", [idOf("equipment", "sled")]);
	addOwn("equipment", "own", "barbell");
	addOwn("equipment", "own too", "BARBELL");
	sync(lookups);
	const written = rowsWritten();

	sync(lookups);

	expect(rowsWritten()).toBe(written);
});

describe("an administrator's own lookup with a built-in name", () => {
	it("keeps its uses when a built-in one is renamed to its name", () => {
		sync({
			equipment: [{ key: "trap-bar", name: "Trap Bar" }],
			muscleGroups: [{ key: "upper-back", name: "Middle Back" }],
			categories: [{ key: "mobility", name: "Stretching" }],
			repetitionUnits: [{ key: "seconds", name: "Secs" }],
			weightUnits: [{ key: "kg", name: "Kilos" }],
		});
		const old = {
			equipment: idOf("equipment", "trap-bar"),
			muscle: idOf("muscleGroups", "upper-back"),
			category: idOf("categories", "mobility"),
			reps: idOf("repetitionUnits", "seconds"),
			weight: idOf("weightUnits", "kg"),
		};
		addOwn("equipment", "own bar", "hex bar");
		addOwn("muscleGroups", "own back", "upper back");
		addOwn("categories", "own mobility", "mobility");
		addOwn("repetitionUnits", "own seconds", "seconds");
		addOwn("weightUnits", "own kg", "KG");
		addGym("Built-in", [old.equipment]);
		addGym("Own", ["own bar"]);
		addGym("Both", [old.equipment, "own bar"]);
		addExercise("Row", {
			equipmentId: old.equipment,
			categoryId: old.category,
			primary: [old.muscle],
			secondary: ["own back"],
		});
		addExercise("Pull", {
			equipmentId: "own bar",
			categoryId: "own mobility",
			primary: ["own back"],
			secondary: [old.muscle],
		});
		addExercise("Shrug", { primary: [old.muscle, "own back"] });
		addExercise("Curl", { secondary: [old.muscle, "own back"] });
		addSet({ repetitionUnitId: old.reps, weightUnitId: old.weight });
		addProfile({
			defaultRepetitionUnitId: old.reps,
			defaultWeightUnitId: old.weight,
		});

		sync({
			equipment: [{ key: "trap-bar", name: "Hex Bar" }],
			muscleGroups: [{ key: "upper-back", name: "Upper Back" }],
			categories: [{ key: "mobility", name: "Mobility" }],
			repetitionUnits: [{ key: "seconds", name: "Seconds" }],
			weightUnits: [{ key: "kg", name: "kg" }],
		});

		expect(saved("equipment")).toEqual([
			{ id: "own bar", name: "Hex Bar", key: "trap-bar", retired: false },
		]);
		expect(idOf("muscleGroups", "upper-back")).toBe("own back");
		expect(idOf("categories", "mobility")).toBe("own mobility");
		expect(idOf("repetitionUnits", "seconds")).toBe("own seconds");
		expect(idOf("weightUnits", "kg")).toBe("own kg");

		for (const gym of ["Built-in", "Own", "Both"]) {
			expect(gymEquipment(gym)).toEqual(["trap-bar"]);
		}
		const exercises = db.query.exercises
			.findMany({
				where: (exercise, { inArray }) =>
					inArray(exercise.id, ["Curl", "Pull", "Row", "Shrug"]),
				orderBy: (exercise) => asc(exercise.name),
				with: { primaryMuscles: true, secondaryMuscles: true },
			})
			.sync()
			.map((exercise) => ({
				name: exercise.name,
				equipmentId: exercise.equipmentId,
				primary: exercise.primaryMuscles.map((each) => each.muscleGroupId),
				secondary: exercise.secondaryMuscles.map((each) => each.muscleGroupId),
			}));
		expect(exercises).toEqual([
			{
				name: "Curl",
				equipmentId: null,
				primary: [],
				secondary: ["own back"],
			},
			{
				name: "Pull",
				equipmentId: "own bar",
				primary: ["own back"],
				secondary: [],
			},
			{
				name: "Row",
				equipmentId: "own bar",
				primary: ["own back"],
				secondary: [],
			},
			{
				name: "Shrug",
				equipmentId: null,
				primary: ["own back"],
				secondary: [],
			},
		]);
		expect(db.select().from(schema.workoutSets).all()).toMatchObject([
			{ repetitionUnitId: "own seconds", weightUnitId: "own kg" },
		]);
		expect(db.select().from(schema.userProfiles).all()).toMatchObject([
			{
				defaultRepetitionUnitId: "own seconds",
				defaultWeightUnitId: "own kg",
			},
		]);
	});

	it("combines several that differ only in case, keeping the exact one's id", () => {
		addOwn("equipment", "upper", "SLED");
		addOwn("equipment", "exact", "Sled");
		addGym("Garage", ["upper"]);
		addGym("Shed", ["exact"]);

		sync({ equipment: [{ key: "sled", name: "Sled" }] });

		expect(saved("equipment")).toEqual([
			{ id: "exact", name: "Sled", key: "sled", retired: false },
		]);
		expect(gymEquipment("Garage")).toEqual(["sled"]);
		expect(gymEquipment("Shed")).toEqual(["sled"]);
	});

	it("is not affected by a retired built-in one of that name", () => {
		sync({ equipment: [{ key: "sled", name: "Prowler" }] });
		addGym("Garage", [idOf("equipment", "sled")]);
		addOwn("equipment", "own", "Sled");
		addOwn("equipment", "own bench", "Bench");

		sync({
			equipment: [
				{ key: "sled", name: "Sled", retired: true },
				{ key: "bench", name: "Bench", retired: true },
			],
		});

		expect(saved("equipment")).toMatchObject([
			{ id: "own bench", name: "Bench", key: null, retired: false },
			{ id: "own", name: "Sled", key: null, retired: false },
			{ name: "Sled (retired)", key: "sled", retired: true },
		]);
	});
});

describe("a retired lookup", () => {
	type Use = {
		by: string;
		type: LookupType;
		use: (id: string) => void;
		stopUsing: () => void;
	};
	const uses: Use[] = [
		{
			by: "a gym",
			type: "equipment",
			use: (id) => addGym("Garage", [id]),
			stopUsing: () => db.delete(schema.gyms).run(),
		},
		{
			by: "an exercise's equipment",
			type: "equipment",
			use: (id) => addExercise("Push", { equipmentId: id }),
			stopUsing: () =>
				db.update(schema.exercises).set({ equipmentId: null }).run(),
		},
		{
			by: "an exercise's category",
			type: "categories",
			use: (id) => addExercise("Push", { categoryId: id }),
			stopUsing: () => db.delete(schema.exercises).run(),
		},
		{
			by: "an exercise's primary muscles",
			type: "muscleGroups",
			use: (id) => addExercise("Push", { primary: [id] }),
			stopUsing: () => db.delete(schema.exercisePrimaryMuscles).run(),
		},
		{
			by: "an exercise's secondary muscles",
			type: "muscleGroups",
			use: (id) => addExercise("Push", { secondary: [id] }),
			stopUsing: () => db.delete(schema.exerciseSecondaryMuscles).run(),
		},
		{
			by: "the repetitions of a logged set",
			type: "repetitionUnits",
			use: (id) => addSet({ repetitionUnitId: id }),
			stopUsing: () => db.delete(schema.workoutSets).run(),
		},
		{
			by: "the weight of a logged set",
			type: "weightUnits",
			use: (id) => addSet({ weightUnitId: id }),
			stopUsing: () => db.delete(schema.workoutSets).run(),
		},
		{
			by: "a profile's default repetition unit",
			type: "repetitionUnits",
			use: (id) => addProfile({ defaultRepetitionUnitId: id }),
			stopUsing: () => db.delete(schema.userProfiles).run(),
		},
		{
			by: "a profile's default weight unit",
			type: "weightUnits",
			use: (id) => addProfile({ defaultWeightUnitId: id }),
			stopUsing: () => db.delete(schema.userProfiles).run(),
		},
	];

	it.each(uses)(
		"stays, marked, until $by no longer uses it",
		({ type, use, stopUsing }) => {
			const active = { [type]: [{ key: "old", name: "Old" }] };
			const retired = { [type]: [{ key: "old", name: "Old", retired: true }] };
			sync(active);
			const id = idOf(type, "old");
			const row = (isRetired: boolean) => ({
				id,
				name: "Old",
				key: "old",
				retired: isRetired,
			});
			use(id);

			sync(retired);
			expect(saved(type)).toContainEqual(row(true));

			sync(active);
			expect(saved(type)).toContainEqual(row(false));

			sync(retired);
			stopUsing();
			sync(retired);
			expect(saved(type).map(({ key }) => key)).not.toContain("old");
		},
	);

	it("stays marked when a later catalog no longer mentions it", () => {
		sync({ equipment: [{ key: "sled", name: "Sled" }] });
		addGym("Garage", [idOf("equipment", "sled")]);
		sync({ equipment: [{ key: "sled", name: "Sled", retired: true }] });
		db.delete(schema.gyms).run();

		sync({});

		expect(saved("equipment")).toMatchObject([{ key: "sled", retired: true }]);
	});

	it("can give its name to another built-in one", () => {
		sync({ equipment: [{ key: "bands", name: "Band" }] });
		const id = idOf("equipment", "bands");
		addGym("Garage", [id]);

		sync({
			equipment: [
				{ key: "loop-band", name: "Band" },
				{ key: "bands", name: "Old Band", retired: true },
			],
		});

		expect(saved("equipment")).toEqual([
			{
				id: expect.any(String),
				name: "Band",
				key: "loop-band",
				retired: false,
			},
			{ id, name: "Old Band", key: "bands", retired: true },
		]);
		expect(gymEquipment("Garage")).toEqual(["bands"]);
	});
});

describe("a retired lookup whose new name an administrator already uses", () => {
	const oldBand = { key: "bands", name: "Old Band", retired: true as const };

	beforeEach(() => {
		sync({
			equipment: [
				{ key: "bands", name: "Band" },
				{ key: "loop", name: "Loop" },
			],
		});
		addOwn("equipment", "own", "Old Band");
	});

	it.each([
		["a new", "tube"],
		["an existing", "loop"],
	])("still gives its old name to %s built-in one", (_, key) => {
		addGym("Garage", [idOf("equipment", "bands")]);
		const lookups = { equipment: [{ key, name: "Band" }, oldBand] };

		sync(lookups);
		const written = rowsWritten();
		sync(lookups);

		expect(rowsWritten()).toBe(written);
		expect(saved("equipment")).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ name: "Band", key }),
				expect.objectContaining({ name: "Old Band (retired)", key: "bands" }),
				expect.objectContaining({ id: "own", name: "Old Band", key: null }),
			]),
		);
	});

	it("is removed when nothing uses it", () => {
		sync({
			equipment: [{ key: "loop", name: "Band" }, oldBand],
		});

		expect(saved("equipment").map(({ name }) => name)).toEqual([
			"Band",
			"Old Band",
		]);
	});
});

describe("split equipment", () => {
	const barbell = { key: "barbell", name: "Barbell" };
	const trapBar = { key: "trap-bar", name: "Trap Bar", splitFrom: "barbell" };

	beforeEach(() => {
		sync({
			equipment: [barbell, { key: "cable", name: "Cable" }],
		});
		addGym("Garage", [idOf("equipment", "barbell")]);
		addGym("Studio", [idOf("equipment", "cable")]);
	});

	it("is added to gyms that have the original", () => {
		sync({ equipment: [barbell, trapBar] });

		expect(gymEquipment("Garage")).toEqual(["barbell", "trap-bar"]);
		expect(gymEquipment("Studio")).toEqual(["cable"]);
	});

	it("doesn't come back after the owner removes it, also when it was retired in between", () => {
		sync({ equipment: [barbell, trapBar] });
		removeFromGym("Garage", "trap-bar");

		sync({ equipment: [barbell, trapBar] });
		expect(gymEquipment("Garage")).toEqual(["barbell"]);

		sync({ equipment: [barbell, { ...trapBar, retired: true }] });
		expect(saved("equipment").map(({ key }) => key)).not.toContain("trap-bar");
		sync({ equipment: [barbell, trapBar] });
		expect(gymEquipment("Garage")).toEqual(["barbell"]);
	});

	it("is not added to a gym that is made later", () => {
		sync({ equipment: [barbell, trapBar] });
		addGym("Shed", [idOf("equipment", "barbell")]);

		sync({ equipment: [barbell, trapBar] });

		expect(gymEquipment("Shed")).toEqual(["barbell"]);
	});

	it("is added once to a gym that had an administrator's own one of that name", () => {
		addOwn("equipment", "own", "trap bar");
		addGym("Shed", [idOf("equipment", "barbell"), "own"]);

		sync({ equipment: [barbell, trapBar] });

		expect(gymEquipment("Shed")).toEqual(["barbell", "trap-bar"]);
		expect(gymEquipment("Garage")).toEqual(["barbell", "trap-bar"]);
	});

	it("follows a split of a split when releases were skipped, in any order", () => {
		sync({
			equipment: [
				{ key: "open-trap-bar", name: "Open Bar", splitFrom: "trap-bar" },
				trapBar,
				barbell,
			],
		});

		expect(gymEquipment("Garage")).toEqual([
			"barbell",
			"open-trap-bar",
			"trap-bar",
		]);
		expect(gymEquipment("Studio")).toEqual(["cable"]);
	});

	it("reaches gyms through a split that came and was retired in skipped releases", () => {
		const openBar = {
			key: "open-trap-bar",
			name: "Open Bar",
			splitFrom: "trap-bar",
		};
		const equipment = [
			barbell,
			{ ...trapBar, retired: true as const },
			openBar,
		];

		sync({ equipment });
		expect(gymEquipment("Garage")).toEqual(["barbell", "open-trap-bar"]);

		removeFromGym("Garage", "open-trap-bar");
		sync({ equipment });
		expect(gymEquipment("Garage")).toEqual(["barbell"]);
	});

	it("is not added to a gym whose owner removed the original", () => {
		sync({ equipment: [barbell, trapBar] });
		removeFromGym("Garage", "trap-bar");

		sync({
			equipment: [
				barbell,
				{ ...trapBar, retired: true },
				{ key: "open-trap-bar", name: "Open Bar", splitFrom: "trap-bar" },
			],
		});

		expect(gymEquipment("Garage")).toEqual(["barbell"]);
	});

	it("is added when the original is retired by the same catalog", () => {
		sync({ equipment: [{ ...barbell, retired: true }, trapBar] });

		expect(gymEquipment("Garage")).toEqual(["barbell", "trap-bar"]);
	});

	it("is not added when it was already there before the catalog called it a split", () => {
		sync({ equipment: [barbell, { key: "trap-bar", name: "Trap Bar" }] });

		sync({ equipment: [barbell, trapBar] });

		expect(gymEquipment("Garage")).toEqual(["barbell"]);
	});
});
