import { asc, eq } from "drizzle-orm";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { schema } from "@/db/schema";
import { ExerciseLoadTypeEnum } from "@/db/schema/exercises";
import { database } from "@/test/db-mock";
import {
	addExercise,
	addPlan,
	addProfile,
	addRoutine,
	addRoutineDay,
	addSession,
	seedReferenceData,
} from "@/test/workout-seed";

vi.mock("@/db", () => import("@/test/db-mock"));

import {
	DataImportError,
	exportUserData,
	importUserData,
} from "@/lib/data-portability";

const NOW = new Date("2026-05-01T12:00:00.000Z");
const START = new Date("2026-04-01T10:00:00.000Z");
const CSV_HEADER =
	"Date,Workout Name,Duration (min),Exercise,Set Order,Set Type,Weight,Weight Unit,Reps,Rep Unit,RPE,Rest (s),Notes,Body Weight,Body Weight Unit";

const importCsv = (userId: string, ...lines: string[]) =>
	importUserData(userId, { format: "csv", content: lines.join("\n") });
const importJson = (userId: string, data: object) =>
	importUserData(userId, {
		format: "json",
		content: JSON.stringify({ version: 1, ...data }),
	});
const sessionUsing = (exerciseName: string) => ({
	name: "Session",
	startTime: START.toISOString(),
	setGroups: [{ sets: [{ exerciseName }] }],
});
const LOAD_TYPES = Object.values(ExerciseLoadTypeEnum);

/** A user's saved sessions with their set groups and sets. Seeded units have their name as id. */
function savedSessions(userId: string) {
	return database.db.query.workoutSessions
		.findMany({
			where: eq(schema.workoutSessions.userId, userId),
			with: {
				setGroups: {
					orderBy: asc(schema.workoutSetGroups.order),
					with: {
						sets: {
							orderBy: asc(schema.workoutSets.order),
							with: { exercise: true },
						},
					},
				},
			},
		})
		.sync();
}

const savedSets = (userId: string) =>
	savedSessions(userId).flatMap((session) =>
		session.setGroups.flatMap((group) => group.sets),
	);

const customExercises = (userId: string) =>
	database.db.query.exercises
		.findMany({
			where: eq(schema.exercises.createdByUserId, userId),
			with: { primaryMuscles: true, secondaryMuscles: true },
		})
		.sync();

/** Every row an import can write. */
function savedRows() {
	const { db } = database;
	return [
		schema.exercises,
		schema.exercisePrimaryMuscles,
		schema.exerciseSecondaryMuscles,
		schema.exerciseInstructions,
		schema.routines,
		schema.routineDays,
		schema.routineDayWeekdays,
		schema.workoutSessions,
		schema.workoutSetGroups,
		schema.workoutSets,
	].map((table) => db.select().from(table).all());
}

beforeEach(async () => {
	vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
	database.reset();
	await seedReferenceData(database.db);
});

afterEach(() => {
	vi.useRealTimers();
});

afterAll(() => database.close());

/** What `seedFullUser` saves, as its JSON export must read. */
const FULL_EXPORT = {
	version: 1,
	exportedAt: "2026-05-01T12:00:00.000Z",
	profile: {
		theme: "system",
		defaultWeightUnit: "kg",
		defaultRepetitionUnit: null,
		bodyWeight: 80,
		bodyWeightUnit: "kg",
	},
	gyms: [{ name: "Home Gym", equipment: ["Landmine"] }],
	customExercises: [
		{
			name: "Landmine Press",
			category: "Strength",
			level: "intermediate",
			equipment: "Landmine",
			force: "push",
			mechanic: "compound",
			loadType: "assisted",
			primaryMuscles: ["Shoulders", "Chest"],
			secondaryMuscles: ["Triceps"],
			instructions: ["Brace", "Press up at an angle"],
		},
	],
	exerciseLoadTypes: [
		{ name: "ex_1", loadType: "external" },
		{ name: "ex_2", loadType: "external" },
		{ name: "Landmine Press", loadType: "assisted" },
	],
	routines: [
		{
			name: "Push Pull",
			description: "Weekly split",
			days: [
				{
					description: "Push day",
					weekdays: [1, 4],
					setGroups: [
						{
							type: "NORMAL",
							comment: "Main lift",
							sets: [
								{
									exerciseName: "Landmine Press",
									type: "NORMAL",
									reps: 8,
									repetitionUnit: "Repetitions",
									weight: 102.05820000000001,
									weightUnit: "lb",
									restTime: 120,
									rpe: 7.5,
									completed: true,
								},
							],
						},
					],
				},
				{ description: "Pull day", weekdays: [2], setGroups: [] },
			],
		},
	],
	sessions: [
		{
			name: "Unfinished",
			notes: "",
			impression: null,
			startTime: "2026-04-02T10:00:00.000Z",
			endTime: null,
			bodyWeight: null,
			bodyWeightUnit: null,
			setGroups: [],
		},
		{
			name: "Push day",
			notes: "Felt strong",
			impression: 4,
			startTime: "2026-04-01T10:00:00.000Z",
			endTime: "2026-04-01T11:00:00.000Z",
			bodyWeight: 180.5,
			bodyWeightUnit: "lb",
			setGroups: [
				{
					type: "SUPERSET",
					comment: "No rest between exercises",
					sets: [
						{
							exerciseName: "Landmine Press",
							type: "WARMUP",
							reps: 5,
							repetitionUnit: "Repetitions",
							weight: 22.5,
							weightUnit: "kg",
							restTime: 0,
							rpe: null,
							completed: true,
						},
						{
							exerciseName: "ex_1",
							type: "FAILURE",
							reps: 45,
							repetitionUnit: "Seconds",
							weight: 102.05820000000001,
							weightUnit: "lb",
							restTime: 90,
							rpe: 9.5,
							completed: false,
						},
					],
				},
				{
					type: "NORMAL",
					comment: null,
					sets: [
						{
							exerciseName: "ex_2",
							type: "DROPSET",
							reps: 12,
							repetitionUnit: "Repetitions",
							weight: 0,
							weightUnit: "Body Weight",
							restTime: 0,
							rpe: null,
							completed: true,
						},
					],
				},
			],
		},
	],
};

/** Rows are added out of order where the export has to sort them. */
async function seedFullUser(userId: string) {
	const { db } = database;
	await addProfile(db, userId, "kg", null, {
		bodyWeight: 80,
		bodyWeightUnit: "kg",
	});
	await addExercise(db, {
		id: "custom",
		name: "Landmine Press",
		createdByUserId: userId,
		level: "intermediate",
		force: "push",
		mechanic: "compound",
		loadType: "assisted",
		equipment: "Landmine",
		primaryMuscles: ["Shoulders", "Chest"],
		secondaryMuscles: ["Triceps"],
		instructions: ["Brace", "Press up at an angle"],
	});
	await db.insert(schema.gyms).values({ id: "gym", userId, name: "Home Gym" });
	await db
		.insert(schema.gymEquipment)
		.values({ id: "gym_landmine", gymId: "gym", equipmentId: "Landmine" });

	await addRoutine(db, {
		id: "routine",
		userId,
		name: "Push Pull",
		description: "Weekly split",
	});
	await addRoutineDay(db, {
		id: "push",
		userId,
		routineId: "routine",
		description: "Push day",
		weekdays: [1, 4],
	});
	await addRoutineDay(db, {
		id: "pull",
		userId,
		routineId: "routine",
		description: "Pull day",
		weekdays: [2],
	});
	await addPlan(db, { userId, routineDayId: "push" }, [
		{
			order: 0,
			comment: "Main lift",
			sets: [
				{
					exerciseId: "custom",
					order: 0,
					reps: 8,
					weight: 102.05820000000001,
					weightUnit: "lb",
					restTime: 120,
					rpe: 7.5,
				},
			],
		},
	]);

	await addSession(db, {
		id: "finished",
		userId,
		name: "Push day",
		notes: "Felt strong",
		impression: 4,
		startTime: START,
		bodyWeight: 180.5,
		bodyWeightUnit: "lb",
		groups: [],
	});
	await addSession(db, {
		id: "unfinished",
		userId,
		name: "Unfinished",
		startTime: new Date("2026-04-02T10:00:00.000Z"),
		endTime: null,
		groups: [],
	});
	await addPlan(db, { userId, sessionId: "finished" }, [
		{
			order: 6,
			sets: [
				{
					exerciseId: "ex_2",
					order: 0,
					type: "DROPSET",
					reps: 12,
					weight: 0,
					weightUnit: "Body Weight",
				},
			],
		},
		{
			order: 2,
			type: "SUPERSET",
			comment: "No rest between exercises",
			sets: [
				{
					exerciseId: "ex_1",
					order: 5,
					type: "FAILURE",
					reps: 45,
					repetitionUnit: "Seconds",
					weight: 102.05820000000001,
					weightUnit: "lb",
					restTime: 90,
					rpe: 9.5,
					completed: false,
				},
				{ exerciseId: "custom", order: 3, type: "WARMUP", weight: 22.5 },
			],
		},
	]);
}

describe("JSON", () => {
	it("exports everything a user has in the version 1 format", async () => {
		await seedFullUser("user_1");

		// Unindented, which about halves the size of a file to import.
		expect(exportUserData("user_1", "json")).toBe(JSON.stringify(FULL_EXPORT));
	});

	it("exports a user without any data or profile", () => {
		expect(JSON.parse(exportUserData("user_1", "json"))).toEqual({
			version: 1,
			exportedAt: "2026-05-01T12:00:00.000Z",
			profile: {
				theme: "system",
				defaultWeightUnit: null,
				defaultRepetitionUnit: null,
				bodyWeight: null,
				bodyWeightUnit: null,
			},
			gyms: [],
			customExercises: [],
			exerciseLoadTypes: [],
			routines: [],
			sessions: [],
		});
	});

	it("restores exercises, routines and sessions for another user, with routine sets not completed", async () => {
		await seedFullUser("user_1");

		const result = importUserData("user_2", {
			format: "json",
			content: exportUserData("user_1", "json"),
		});

		expect(result).toEqual({
			importedSessions: 2,
			importedRoutines: 1,
			createdExercises: 1,
		});
		const restored = JSON.parse(exportUserData("user_2", "json"));
		expect(restored.customExercises).toEqual(FULL_EXPORT.customExercises);
		expect(restored.exerciseLoadTypes).toEqual(FULL_EXPORT.exerciseLoadTypes);
		expect(restored.sessions).toEqual(FULL_EXPORT.sessions);
		const [routine] = FULL_EXPORT.routines;
		const [push, pull] = routine.days;
		const [group] = push.setGroups;
		expect(restored.routines).toEqual([
			{
				...routine,
				days: [
					{
						...push,
						setGroups: [
							{ ...group, sets: [{ ...group.sets[0], completed: false }] },
						],
					},
					pull,
				],
			},
		]);
		// Gyms and profile settings in the file are ignored.
		expect(restored.gyms).toEqual([]);
		expect(restored.profile.defaultWeightUnit).toBeNull();
		expect(restored.profile.bodyWeight).toBeNull();
	});

	it("leaves the importing user's profile unchanged", async () => {
		await seedFullUser("user_1");
		await addProfile(database.db, "user_2", "lb", null, {
			bodyWeight: 150,
			bodyWeightUnit: "lb",
		});
		const profile = () => JSON.parse(exportUserData("user_2", "json")).profile;
		const before = profile();

		importUserData("user_2", {
			format: "json",
			content: exportUserData("user_1", "json"),
		});

		expect(profile()).toEqual(before);
	});

	it.each([
		{
			problem: "a value of 0",
			fields: { bodyWeight: 0, bodyWeightUnit: "kg" },
		},
		{
			problem: "a negative value",
			fields: { bodyWeight: -80, bodyWeightUnit: "kg" },
		},
		{
			problem: "a value as text",
			fields: { bodyWeight: "80", bodyWeightUnit: "kg" },
		},
		{
			problem: "an unknown unit",
			fields: { bodyWeight: 80, bodyWeightUnit: "stone" },
		},
		{ problem: "a value without a unit", fields: { bodyWeight: 80 } },
		{
			problem: "a value with a null unit",
			fields: { bodyWeight: 80, bodyWeightUnit: null },
		},
		{ problem: "a unit without a value", fields: { bodyWeightUnit: "kg" } },
	])(
		"rejects a file whose session or profile body weight has $problem",
		({ fields }) => {
			for (const data of [
				{ sessions: [{ ...sessionUsing("ex_1"), ...fields }] },
				{ profile: fields },
			]) {
				const attempt = () => importJson("user_1", data);

				expect(attempt).toThrow(DataImportError);
				expect(attempt).toThrow(/bodyWeight/);
			}
			expect(savedSessions("user_1")).toEqual([]);
		},
	);

	it("exports only the user's own data", async () => {
		await seedFullUser("user_1");
		await addSession(database.db, {
			id: "other",
			userId: "user_2",
			name: "Other user's session",
			startTime: START,
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		});

		const exported = JSON.parse(exportUserData("user_2", "json"));

		expect(exported).toMatchObject({
			gyms: [],
			customExercises: [],
			routines: [],
			sessions: [{ name: "Other user's session" }],
		});
		expect(exported.sessions).toHaveLength(1);
		expect(exportUserData("user_1", "json")).not.toContain("Other user");
		expect(exportUserData("user_2", "csv").split("\n")).toHaveLength(2);
	});

	it("schedules a routine day once per weekday that the file repeats", () => {
		importJson("user_1", {
			routines: [
				{
					name: "Plan",
					days: [{ description: "Day", weekdays: [4, 1, 4, 1] }],
				},
			],
		});

		expect(JSON.parse(exportUserData("user_1", "json")).routines).toMatchObject(
			[{ days: [{ description: "Day", weekdays: [4, 1] }] }],
		);
	});

	it("imports a Custom exercise from a file without load types as external", () => {
		importJson("user_1", {
			customExercises: [{ name: "Assisted Dip", category: "Strength" }],
		});

		expect(customExercises("user_1")).toMatchObject([
			{ name: "Assisted Dip", loadType: "external" },
		]);
	});

	it.each(
		LOAD_TYPES.flatMap((loadType) =>
			(["session", "routine"] as const).map((usedBy) => ({ loadType, usedBy })),
		),
	)(
		"creates a missing shared exercise that only a $usedBy uses as $loadType",
		async ({ loadType, usedBy }) => {
			const { db } = database;
			await addExercise(db, { id: "shared", name: "Shared Dip", loadType });
			const owner = { userId: "user_1" };
			const groups = [[{ exerciseId: "shared", order: 0 }]];
			if (usedBy === "session") {
				await addSession(db, {
					...owner,
					id: "session",
					startTime: START,
					groups,
				});
			} else {
				await addRoutineDay(db, { ...owner, id: "day" });
				await addPlan(db, { ...owner, routineDayId: "day" }, [
					{ order: 0, sets: groups[0] },
				]);
			}
			const content = exportUserData("user_1", "json");
			// The destination is an instance without the shared exercise.
			database.reset();
			await seedReferenceData(database.db);

			importUserData("user_1", { format: "json", content });

			expect(customExercises("user_1")).toMatchObject([
				{ name: "Shared Dip", loadType },
			]);
		},
	);

	it.each(LOAD_TYPES)(
		"leaves an existing %s exercise as it is when the file says otherwise",
		async (loadType) => {
			await addExercise(database.db, {
				id: "shared",
				name: "Shared Dip",
				loadType,
			});

			for (const other of LOAD_TYPES) {
				importJson("user_1", {
					customExercises: [{ name: "Shared Dip", loadType: other }],
					exerciseLoadTypes: [{ name: "Shared Dip", loadType: other }],
					sessions: [sessionUsing("Shared Dip")],
				});
			}

			expect(customExercises("user_1")).toEqual([]);
			expect(savedSets("user_1")[0].exercise).toMatchObject({
				id: "shared",
				loadType,
			});
		},
	);

	it("creates an exercise from a file without load types as external, whatever its name", () => {
		importJson("user_1", {
			routines: [
				{
					name: "Plan",
					days: [
						{
							description: "Day",
							setGroups: [{ sets: [{ exerciseName: "Assisted Pull-Up" }] }],
						},
					],
				},
			],
			sessions: [
				{
					name: "Session",
					startTime: START.toISOString(),
					setGroups: [{ sets: [{ exerciseName: "Assisted Dip" }] }],
				},
			],
		});

		expect(customExercises("user_1")).toMatchObject([
			{ name: "Assisted Pull-Up", loadType: "external" },
			{ name: "Assisted Dip", loadType: "external" },
		]);
	});

	it.each(LOAD_TYPES)(
		"creates a Custom exercise from its own details over the load type list (%s)",
		(loadType) => {
			for (const [index, other] of LOAD_TYPES.entries()) {
				const name = `Dip ${index}`;
				importJson("user_1", {
					customExercises: [{ name, loadType }],
					exerciseLoadTypes: [{ name, loadType: other }],
					sessions: [sessionUsing(name)],
				});
			}

			expect(customExercises("user_1")).toEqual(
				LOAD_TYPES.map(() => expect.objectContaining({ loadType })),
			);
		},
	);

	it("finds a set's load type whatever the case and spaces of its name", () => {
		importJson("user_1", {
			exerciseLoadTypes: [{ name: "Shared Dip", loadType: "assisted" }],
			sessions: [sessionUsing(" shared dip ")],
		});

		expect(customExercises("user_1")).toMatchObject([{ loadType: "assisted" }]);
	});

	it("leaves out another user's Custom exercise that a set of the user names", async () => {
		const { db } = database;
		await addExercise(db, {
			id: "theirs",
			name: "Their Secret Dip",
			createdByUserId: "user_2",
			loadType: "assisted",
		});
		await addSession(db, {
			id: "session",
			userId: "user_1",
			startTime: START,
			groups: [[{ exerciseId: "theirs", order: 0 }]],
		});

		const exported = exportUserData("user_1", "json");

		expect(exported).not.toContain("Their Secret Dip");
		expect(exported).not.toContain("assisted");
		expect(JSON.parse(exported)).toMatchObject({
			exerciseLoadTypes: [],
			sessions: [{ setGroups: [] }],
		});
	});

	it("fills in what a minimal file leaves out", () => {
		importJson("user_1", {
			routines: [{ name: "Plan", days: [{ description: "Day" }] }],
			sessions: [
				{
					name: "Minimal",
					startTime: "not a date",
					endTime: "not a date",
					setGroups: [{ sets: [{ exerciseName: "ex_1" }] }],
				},
			],
		});

		expect(savedSessions("user_1")).toMatchObject([
			{
				name: "Minimal",
				notes: "",
				impression: null,
				startTime: NOW,
				endTime: null,
				setGroups: [
					{
						type: "NORMAL",
						comment: null,
						sets: [
							{
								exerciseId: "ex_1",
								type: "NORMAL",
								reps: 0,
								weight: 0,
								restTime: 0,
								rpe: null,
								completed: true,
							},
						],
					},
				],
			},
		]);
	});
});

describe("links to unassisted versions", () => {
	const assisted = (name: string, unassistedVersion?: string | null) => ({
		name,
		loadType: "assisted",
		unassistedVersion,
	});
	/** The user's custom exercises by name, with the name each links to. */
	const links = (userId = "user_1") =>
		Object.fromEntries(
			database.db.query.exercises
				.findMany({
					where: eq(schema.exercises.createdByUserId, userId),
					with: { unassistedVersion: true },
				})
				.sync()
				.map((exercise) => [
					exercise.name,
					exercise.unassistedVersion?.name ?? null,
				]),
		);
	const exportedLinks = () =>
		Object.fromEntries(
			JSON.parse(exportUserData("user_1", "json")).customExercises.map(
				(exercise: { name: string; unassistedVersion?: string }) => [
					exercise.name,
					exercise.unassistedVersion,
				],
			),
		);

	it("survive a round trip, also to an exercise later in the file", async () => {
		const { db } = database;
		const own = { createdByUserId: "user_1" };
		await addExercise(db, { id: "z", name: "Z pull-up", ...own });
		await addExercise(db, {
			id: "a",
			name: "A band pull-up",
			loadType: "assisted",
			unassistedVersionId: "z",
			...own,
		});
		await addExercise(db, {
			id: "b",
			name: "B band dip",
			loadType: "assisted",
			unassistedVersionId: "ex_1",
			...own,
		});
		const content = exportUserData("user_1", "json");
		expect(JSON.parse(content).version).toBe(1);

		importUserData("user_2", { format: "json", content });

		expect(links("user_2")).toEqual({
			"A band pull-up": "Z pull-up",
			"B band dip": "ex_1",
			"Z pull-up": null,
		});
		expect(links("user_1")).toEqual(links("user_2"));
	});

	it("leaves a link out of the export while its load types don't fit", async () => {
		const { db } = database;
		const own = { createdByUserId: "user_1", unassistedVersionId: "target" };
		await addExercise(db, { id: "target", name: "Target" });
		await addExercise(db, {
			id: "band",
			name: "Band",
			loadType: "assisted",
			...own,
		});
		await addExercise(db, { id: "was_assisted", name: "Was assisted", ...own });
		expect(exportedLinks()).toEqual({ Band: "Target" });

		await db
			.update(schema.exercises)
			.set({ loadType: "assisted" })
			.where(eq(schema.exercises.id, "target"));
		expect(exportedLinks()).toEqual({});
	});

	it("matches the target whatever the case and spaces of its name", () => {
		importJson("user_1", { customExercises: [assisted("Band", "  EX_1 ")] });

		expect(links()).toEqual({ Band: "ex_1" });
	});

	it("finds a target that only a session of the file creates", () => {
		importJson("user_1", {
			customExercises: [assisted("Band", "Pull-up")],
			sessions: [sessionUsing("Pull-up")],
		});

		expect(links()).toEqual({ Band: "Pull-up", "Pull-up": null });
	});

	it("imports without a link when the target is missing or doesn't fit", async () => {
		const { db } = database;
		await addExercise(db, {
			id: "archived",
			name: "Archived",
			archivedAt: START,
		});
		await addExercise(db, {
			id: "theirs",
			name: "Theirs",
			createdByUserId: "user_2",
		});

		const result = importJson("user_1", {
			customExercises: [
				assisted("No target"),
				assisted("Null target", null),
				assisted("Missing target", "Nowhere"),
				assisted("Archived target", "Archived"),
				assisted("Their target", "Theirs"),
				assisted("Assisted target", "No target"),
				assisted("Itself", "Itself"),
				{ name: "Not assisted", unassistedVersion: "ex_1" },
			],
		});

		expect(result.createdExercises).toBe(8);
		expect(Object.values(links())).toEqual(Array(8).fill(null));
	});

	it("never changes the link of an exercise that already exists", async () => {
		await addExercise(database.db, {
			id: "band",
			name: "Band",
			loadType: "assisted",
			unassistedVersionId: "ex_1",
			createdByUserId: "user_1",
		});
		await addExercise(database.db, {
			id: "machine",
			name: "Machine",
			loadType: "assisted",
			createdByUserId: "user_1",
		});

		importJson("user_1", {
			customExercises: [assisted("Band", "ex_2"), assisted("Machine", "ex_2")],
		});
		expect(links()).toEqual({ Band: "ex_1", Machine: null });

		// The second entry finds the exercise that the first one created.
		importJson("user_1", {
			customExercises: [assisted("New"), assisted("new", "ex_2")],
		});
		expect(links()).toMatchObject({ New: null });
	});
});

describe("CSV", () => {
	it("exports one line per set, newest session first", async () => {
		const { db } = database;
		await addExercise(db, { id: "formula", name: "=SUM(A1:A5)" });
		await addSession(db, {
			id: "oldest",
			userId: "user_1",
			name: 'Push, "Heavy"',
			notes: "Felt strong\nPR day",
			startTime: START,
			endTime: new Date("2026-04-01T10:45:00.000Z"),
			bodyWeight: 82.5,
			bodyWeightUnit: "kg",
			groups: [
				[
					{
						exerciseId: "ex_1",
						order: 1,
						weight: 185.5,
						weightUnit: "lb",
						rpe: 8.5,
						restTime: 120,
					},
					{ exerciseId: "ex_1", order: 0, type: "WARMUP", reps: 10 },
				],
				[{ exerciseId: "formula", order: 0, repetitionUnit: "Seconds" }],
			],
		});
		await addSession(db, {
			id: "unfinished",
			userId: "user_1",
			name: "+10 lbs",
			notes: "@home",
			startTime: new Date("2026-04-02T10:00:00.000Z"),
			endTime: null,
			groups: [[{ exerciseId: "ex_2", order: 0 }]],
		});
		await addSession(db, {
			id: "backwards",
			userId: "user_1",
			name: "Ends early",
			notes: '=HYPERLINK("a","b")',
			startTime: new Date("2026-04-03T10:00:00.000Z"),
			endTime: new Date("2026-04-03T09:00:00.000Z"),
			groups: [[{ exerciseId: "ex_2", order: 0 }]],
		});

		expect(exportUserData("user_1", "csv")).toBe(
			[
				CSV_HEADER,
				'2026-04-03T10:00:00.000Z,Ends early,,ex_2,1,NORMAL,100,kg,5,Repetitions,,0,"\'=HYPERLINK(""a"",""b"")",,',
				"2026-04-02T10:00:00.000Z,'+10 lbs,,ex_2,1,NORMAL,100,kg,5,Repetitions,,0,'@home,,",
				'2026-04-01T10:00:00.000Z,"Push, ""Heavy""",45,ex_1,1,WARMUP,100,kg,10,Repetitions,,0,"Felt strong\nPR day",82.5,kg',
				'2026-04-01T10:00:00.000Z,"Push, ""Heavy""",45,ex_1,2,NORMAL,185.5,lb,5,Repetitions,8.5,120,"Felt strong\nPR day",82.5,kg',
				`2026-04-01T10:00:00.000Z,"Push, ""Heavy""",45,'=SUM(A1:A5),1,NORMAL,100,kg,5,Seconds,,0,"Felt strong\nPR day",82.5,kg`,
			].join("\n"),
		);
	});

	it("exports only the header for a user without sets", () => {
		expect(exportUserData("user_1", "csv")).toBe(CSV_HEADER);
	});

	it("reads back its own export unchanged", async () => {
		const { db } = database;
		await addSession(db, {
			id: "first",
			userId: "user_1",
			name: 'Upper "A", heavy',
			notes: "Great session,\nnew PR\r\ntoday",
			startTime: START,
			bodyWeight: 181.25,
			bodyWeightUnit: "lb",
			groups: [
				[
					{ exerciseId: "ex_1", order: 0, type: "WARMUP", rpe: 6 },
					{ exerciseId: "ex_1", order: 1, weight: 82.5, restTime: 120 },
				],
				[
					{
						exerciseId: "ex_2",
						order: 0,
						type: "FAILURE",
						weightUnit: "lb",
						repetitionUnit: "Seconds",
					},
				],
				[{ exerciseId: "ex_1", order: 0, type: "DROPSET" }],
			],
		});
		await addSession(db, {
			id: "second",
			userId: "user_1",
			name: "Quick",
			startTime: new Date("2026-04-02T10:00:00.000Z"),
			endTime: new Date("2026-04-02T10:07:00.000Z"),
			groups: [[{ exerciseId: "ex_1", order: 0 }]],
		});
		const exported = exportUserData("user_1", "csv");

		const result = importUserData("user_2", {
			format: "csv",
			// Spreadsheets add a byte order mark when they save a CSV file.
			content: `\uFEFF${exported}`,
		});

		expect(result).toEqual({
			importedSessions: 2,
			importedRoutines: 0,
			createdExercises: 0,
		});
		expect(exportUserData("user_2", "csv")).toBe(exported);
		// The export lists the newest session first, and the import keeps that order.
		expect(savedSessions("user_2")).toMatchObject([
			{ name: "Quick", bodyWeight: null, bodyWeightUnit: null },
			{ name: 'Upper "A", heavy', bodyWeight: 181.25, bodyWeightUnit: "lb" },
		]);
	});

	it.each([
		{ problem: "a value of 0", value: "0", unit: "kg" },
		{ problem: "a negative value", value: "-80", unit: "kg" },
		{ problem: "a value that isn't a number", value: "heavy", unit: "kg" },
		{ problem: "no value", value: "", unit: "kg" },
		{ problem: "no unit", value: "80", unit: "" },
		{ problem: "another unit", value: "80", unit: "Body Weight" },
	])("reads a body weight with $problem as blank", ({ value, unit }) => {
		importCsv(
			"user_1",
			"Exercise,Body Weight,Body Weight Unit",
			`ex_1,${value},${unit}`,
		);

		expect(savedSessions("user_1")).toMatchObject([
			{ bodyWeight: null, bodyWeightUnit: null },
		]);
	});

	it("takes a session's body weight from its first row that has one", () => {
		importCsv(
			"user_1",
			"Exercise,Body Weight,Body Weight Unit",
			"ex_1,,",
			"ex_1,80,kg",
			"ex_1,90,kg",
		);

		expect(savedSessions("user_1")).toMatchObject([
			{ bodyWeight: 80, bodyWeightUnit: "kg" },
		]);
	});

	it("reads back text that starts like a formula or with apostrophes unchanged", async () => {
		const { db } = database;
		await addExercise(db, { id: "minus", name: "-Assisted Dip" });
		await addExercise(db, { id: "equals", name: "=Press" });
		for (const [index, text] of [
			"- felt strong",
			"=1+1",
			"+5 lb",
			"@home",
			"'-x",
			"''=x",
			"'90s playlist",
			'-10%, "deload"\nweek',
		].entries()) {
			await addSession(db, {
				id: `session_${index}`,
				userId: "user_1",
				name: text,
				notes: text,
				startTime: new Date(START.getTime() + index * 86_400_000),
				groups: [
					[{ exerciseId: "minus", order: 0 }],
					[{ exerciseId: "equals", order: 0 }],
				],
			});
		}
		const exported = exportUserData("user_1", "csv");

		const result = importUserData("user_2", {
			format: "csv",
			content: exported,
		});

		expect(result.createdExercises).toBe(0);
		expect(exportUserData("user_2", "csv")).toBe(exported);
		const texts = (userId: string) =>
			savedSessions(userId).map(({ name, notes }) => ({ name, notes }));
		// The export lists the newest session first, and the import keeps that order.
		expect(texts("user_2")).toEqual(texts("user_1").reverse());
	});

	it("reads back units that start like a formula", async () => {
		const { db } = database;
		await addProfile(db, "user_1", "kg", "Repetitions");
		await db.insert(schema.weightUnits).values({ id: "minus_kg", name: "-kg" });
		await db
			.insert(schema.repetitionUnits)
			.values({ id: "plus_reps", name: "+reps" });

		importCsv("user_1", "Exercise,Weight Unit,Rep Unit", "ex_1,'-kg,'+reps");

		expect(savedSets("user_1")).toMatchObject([
			{ weightUnitId: "minus_kg", repetitionUnitId: "plus_reps" },
		]);
	});

	it("doesn't read a number after an apostrophe", () => {
		importCsv("user_1", "Exercise,Weight,Reps", "ex_1,'+50,'+5");

		expect(savedSets("user_1")).toMatchObject([{ weight: 0, reps: 0 }]);
	});

	it("imports a Strong file, taking the weight unit from its header", () => {
		importUserData("user_1", {
			format: "csv",
			content: [
				"Date,Workout Name,Duration,Exercise Name,Set Order,Set Type,Weight (kg),Reps,RPE,Notes",
				"2026-03-15 08:30:00,Leg Day,1h 15m,Back Squat,1,W,60,10,,",
				"2026-03-15 08:30:00,Leg Day,1h 15m,back squat,2,D,100,5.4,9,Strong depth",
				"2026-03-15 08:30:00,Leg Day,1h 15m,Romanian Deadlift,1,F,80,8,15,Later note",
				"2026-03-15 08:30:00,Leg Day,1h 15m,,1,,0,0,,",
			].join("\r\n"),
		});

		expect(savedSessions("user_1")).toMatchObject([
			{
				name: "Leg Day",
				notes: "Strong depth",
				impression: null,
				// Strong writes local times, without a time zone.
				startTime: new Date("2026-03-15T08:30:00"),
				endTime: new Date("2026-03-15T09:45:00"),
				setGroups: [
					{
						type: "NORMAL",
						comment: null,
						sets: [
							{
								exercise: { name: "Back Squat" },
								type: "WARMUP",
								weight: 60,
								weightUnitId: "kg",
								reps: 10,
								rpe: null,
								completed: true,
							},
							{
								exercise: { name: "Back Squat" },
								type: "DROPSET",
								weight: 100,
								weightUnitId: "kg",
								reps: 5,
								rpe: 9,
							},
						],
					},
					{
						sets: [
							{
								exercise: { name: "Romanian Deadlift" },
								type: "FAILURE",
								weight: 80,
								weightUnitId: "kg",
								reps: 8,
								// 15 is out of range.
								rpe: null,
							},
						],
					},
				],
			},
		]);
		expect(savedSets("user_1")).toHaveLength(3);
	});

	it("imports a Hevy file, with one session per start time and title", () => {
		importCsv(
			"user_1",
			"title,start_time,exercise_title,set_type,weight_lbs,reps,rpe",
			"Push,2026-03-15T08:30:00Z,ex_1,warm up,95,8,",
			"Push,2026-03-17T08:30:00Z,ex_1,drop set,135,5,8",
		);

		expect(savedSessions("user_1")).toMatchObject([
			{
				name: "Push",
				startTime: new Date("2026-03-15T08:30:00.000Z"),
				setGroups: [
					{ sets: [{ type: "WARMUP", weight: 95, weightUnitId: "lb" }] },
				],
			},
			{
				name: "Push",
				startTime: new Date("2026-03-17T08:30:00.000Z"),
				setGroups: [
					{ sets: [{ type: "DROPSET", weight: 135, weightUnitId: "lb" }] },
				],
			},
		]);
	});

	it("imports CR line endings, and replaces values it can't read", () => {
		importUserData("user_1", {
			format: "csv",
			content:
				"Exercise,Weight (lbs),Reps,Duration,Rest\rex_1,155,8,invalid,45\rex_1,-5,bad,,-1",
		});

		expect(savedSessions("user_1")).toMatchObject([
			{
				name: "Imported Workout",
				startTime: NOW,
				endTime: NOW,
				setGroups: [
					{
						sets: [
							{ weight: 155, weightUnitId: "lb", reps: 8, restTime: 45 },
							{ weight: 0, weightUnitId: "lb", reps: 0, restTime: 0 },
						],
					},
				],
			},
		]);
	});

	it.each([
		{ duration: "45", endTime: new Date("2026-04-01T10:45:00.000Z") },
		{ duration: "2h", endTime: new Date("2026-04-01T12:00:00.000Z") },
		{ duration: "50 min", endTime: new Date("2026-04-01T10:50:00.000Z") },
		{ duration: "", endTime: START },
		// Later than any date JavaScript can hold.
		{ duration: "999999999999999", endTime: null },
	])(
		"ends a session after a duration of '$duration'",
		({ duration, endTime }) => {
			importCsv(
				"user_1",
				"Date,Exercise,Duration",
				`${START.toISOString()},ex_1,${duration}`,
			);

			expect(savedSessions("user_1")).toMatchObject([
				{ startTime: START, endTime },
			]);
		},
	);
});

describe("a file without body weights", () => {
	it.each([
		{
			source: "an older OpenFit JSON",
			format: "json",
			content: JSON.stringify({
				version: 1,
				profile: { theme: "system", defaultWeightUnit: "kg" },
				sessions: [sessionUsing("ex_1")],
			}),
		},
		{
			source: "an older OpenFit CSV",
			format: "csv",
			content:
				"Date,Workout Name,Duration (min),Exercise,Set Order,Set Type,Weight,Weight Unit,Reps,Rep Unit,RPE,Rest (s),Notes\n2026-04-01T10:00:00.000Z,Push,60,ex_1,1,NORMAL,100,kg,5,Repetitions,,0,",
		},
		{
			source: "a Strong",
			format: "csv",
			content:
				"Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Notes\n2026-03-15 08:30:00,Leg Day,1h 15m,ex_1,1,60,10,",
		},
		{
			source: "a Hevy",
			format: "csv",
			content:
				"title,start_time,exercise_title,set_type,weight_lbs,reps,rpe\nPush,2026-03-15T08:30:00Z,ex_1,normal,95,8,",
		},
	] as const)(
		"imports $source file with a blank body weight, whatever the profile's",
		async ({ format, content }) => {
			await addProfile(database.db, "user_1", "kg", null, {
				bodyWeight: 80,
				bodyWeightUnit: "kg",
			});

			importUserData("user_1", { format, content });

			expect(savedSessions("user_1")).toMatchObject([
				{ bodyWeight: null, bodyWeightUnit: null },
			]);
		},
	);
});

describe("name matching", () => {
	it("ignores case and spaces, and adds one Custom exercise per unknown name", async () => {
		const { db } = database;
		await db.insert(schema.categories).values({ id: "cardio", name: "Cardio" });

		const result = importJson("user_1", {
			routines: [
				{
					name: "Plan",
					days: [
						{
							description: "Day",
							setGroups: [{ sets: [{ exerciseName: "sled push" }] }],
						},
					],
				},
			],
			sessions: [
				{
					name: "Session",
					startTime: START.toISOString(),
					setGroups: [
						{ sets: [{ exerciseName: " EX_1 " }] },
						{ sets: [{ exerciseName: " Sled Push " }] },
					],
				},
			],
		});

		expect(result.createdExercises).toBe(1);
		// Without details it is a beginner exercise in the first category by name.
		const [sledPush, ...others] = customExercises("user_1");
		expect(others).toEqual([]);
		expect(sledPush).toMatchObject({
			name: "sled push",
			categoryId: "cardio",
			equipmentId: null,
			level: "beginner",
			force: null,
			mechanic: null,
		});
		expect(savedSets("user_1").map((set) => set.exerciseId)).toEqual([
			"ex_1",
			sledPush.id,
		]);
	});

	it("matches a Custom exercise's category, equipment and muscles, skipping unknown ones", async () => {
		const { db } = database;
		await db.insert(schema.categories).values({ id: "cardio", name: "Cardio" });
		await addExercise(db, {
			id: "ex_3",
			name: "ex_3",
			equipment: "Barbell",
			primaryMuscles: ["Chest", "Triceps"],
		});

		importJson("user_1", {
			customExercises: [
				{
					name: "Known",
					category: "strength",
					equipment: "BARBELL",
					primaryMuscles: ["chest", "Wings"],
					secondaryMuscles: ["Gills", "triceps"],
				},
				{ name: "Unknown", category: "Juggling", equipment: "Pogo stick" },
				{ name: "EX_1", category: "Strength" },
			],
		});

		expect(customExercises("user_1")).toMatchObject([
			{
				name: "Known",
				categoryId: "strength",
				equipmentId: "Barbell",
				primaryMuscles: [{ muscleGroupId: "Chest" }],
				secondaryMuscles: [{ muscleGroupId: "Triceps" }],
			},
			{ name: "Unknown", categoryId: "cardio", equipmentId: null },
		]);
	});

	it("never matches another user's Custom exercise", async () => {
		await addExercise(database.db, {
			id: "theirs",
			name: "Landmine Press",
			createdByUserId: "user_2",
		});

		importCsv("user_1", "Exercise", "Landmine Press");

		const [own] = customExercises("user_1");
		expect(own.name).toBe("Landmine Press");
		expect(savedSets("user_1").map((set) => set.exerciseId)).toEqual([own.id]);
	});

	it.each(["shared then custom", "custom then shared"] as const)(
		"matches an active shared exercise before an active Custom exercise of the same name (%s)",
		async (order) => {
			await addExercise(database.db, {
				id: "archived_shared",
				name: "Landmine Press",
				archivedAt: START,
			});
			const shared = { id: "shared", name: "Landmine Press" };
			const custom = {
				id: "own",
				name: "Landmine Press",
				createdByUserId: "user_1",
			};
			const exercises =
				order === "shared then custom" ? [shared, custom] : [custom, shared];
			for (const exercise of exercises) {
				await addExercise(database.db, exercise);
			}
			// Without ANALYZE, SQLite's multi-index OR happens to read NULL owners first.
			database.sqlite.exec("analyze exercises");

			try {
				importCsv("user_1", "Exercise", "Landmine Press");
			} finally {
				database.sqlite.exec("drop table if exists sqlite_stat1");
			}

			expect(savedSets("user_1").map((set) => set.exerciseId)).toEqual([
				"shared",
			]);
		},
	);

	it.each([
		["LB", "lb"],
		["lbs", "lb"],
		["Pound", "lb"],
		["pounds", "lb"],
		["kgs", "kg"],
		["kilogram", "kg"],
		["Kilograms", "kg"],
		["body weight", "Body Weight"],
	])("reads the weight unit %s as %s", (name, unit) => {
		importCsv("user_1", "Exercise,Weight Unit", `ex_1,${name}`);

		expect(savedSets("user_1")).toMatchObject([{ weightUnitId: unit }]);
	});

	it.each([
		["rep", "Repetitions"],
		["Reps", "Repetitions"],
		["s", "Seconds"],
		["sec", "Seconds"],
		["secs", "Seconds"],
		["miles", "Miles"],
	])("reads the repetition unit %s as %s", (name, unit) => {
		importCsv("user_1", "Exercise,Rep Unit", `ex_1,${name}`);

		expect(savedSets("user_1")).toMatchObject([{ repetitionUnitId: unit }]);
	});

	it("matches the last by name of units that differ only in case", async () => {
		await database.db
			.insert(schema.weightUnits)
			.values({ id: "upper_kg", name: "KG" });

		importCsv("user_1", "Exercise,Weight Unit", "ex_1,Kg");

		expect(savedSets("user_1")).toMatchObject([{ weightUnitId: "kg" }]);
	});

	it("gives sets with an unknown or missing unit the profile's default units", async () => {
		await addProfile(database.db, "user_1", "kg", "Minutes");

		importCsv(
			"user_1",
			"Exercise,Weight Unit,Rep Unit",
			"ex_1,stone,laps",
			"ex_1,,",
		);

		const defaults = { weightUnitId: "kg", repetitionUnitId: "Minutes" };
		expect(savedSets("user_1")).toMatchObject([defaults, defaults]);
	});

	it("falls back to lb and Repetitions without profile defaults", async () => {
		await addProfile(database.db, "user_2", null);

		// `user_1` has no profile at all.
		for (const userId of ["user_1", "user_2"]) {
			importCsv(userId, "Exercise,Weight Unit", "ex_1,stone", "ex_1,");

			const fallback = { weightUnitId: "lb", repetitionUnitId: "Repetitions" };
			expect(savedSets(userId)).toMatchObject([fallback, fallback]);
		}
	});
});

describe("a file that can't be imported", () => {
	it.each([
		{
			problem: "malformed JSON",
			format: "json",
			content: "{not json",
			message: "Invalid JSON file",
		},
		{
			problem: "an unsupported version",
			format: "json",
			content: '{"version":2}',
			message:
				"Invalid OpenFit export format (version: Invalid input: expected 1)",
		},
		{
			problem: "JSON that isn't an export",
			format: "json",
			content: "null",
			message:
				"Invalid OpenFit export format (Invalid input: expected object, received null)",
		},
		{
			problem: "a CSV file without rows",
			format: "csv",
			content: "Date,Workout Name",
			message: "CSV file must include a header row and at least one set",
		},
		{
			problem: "a CSV file without an exercise column",
			format: "csv",
			content: "Date,Weight,Reps\n2026-04-01,100,5",
			message:
				'CSV header is missing a required "Exercise" or "Exercise Name" column',
		},
		{
			problem: "a CSV file without any exercise",
			format: "csv",
			content: "Exercise,Reps\n,10",
			message: "No valid workout sets found in CSV file",
		},
	] as const)("reports $problem", ({ format, content, message }) => {
		// Without reference data too, because a file is read before it is saved.
		database.reset();

		expect(() => importUserData("user_1", { format, content })).toThrow(
			new DataImportError(message),
		);
	});

	it.each([
		{ missing: "categories", tables: ["exercises", "categories"] },
		{ missing: "weight units", tables: ["weight_units"] },
		{ missing: "repetition units", tables: ["repetition_units"] },
	])("reports missing $missing", ({ tables }) => {
		for (const table of tables) {
			database.sqlite.exec(`delete from ${table}`);
		}

		expect(() => importCsv("user_1", "Exercise", "ex_1")).toThrow(
			new DataImportError(
				"Reference data (categories and units) must be seeded before importing",
			),
		);
		expect(savedSessions("user_1")).toEqual([]);
	});

	it.each(["csv", "json"] as const)(
		"saves nothing when importing %s fails partway",
		async (format) => {
			await seedFullUser("user_1");
			const content = exportUserData("user_1", format);
			const before = savedRows();
			// Sets are the last rows written, after the exercises, routines and sessions.
			database.sqlite.exec(
				"create temp trigger fail_session_set before insert on workout_sets when (select session_id from workout_set_groups where id = new.set_group_id) is not null begin select raise(abort, 'insert blocked'); end",
			);

			try {
				const attempt = () => importUserData("user_2", { format, content });
				expect(attempt).toThrow("insert blocked");
				expect(attempt).not.toThrow(DataImportError);
			} finally {
				database.sqlite.exec("drop trigger fail_session_set");
			}

			expect(savedRows()).toEqual(before);
		},
	);
});

describe("workouts in progress", () => {
	const setGroupFor = (completed = true) => ({
		type: "NORMAL",
		sets: [{ exerciseName: "ex_1", completed }],
	});
	const endTimesByName = (userId = "user_1") =>
		Object.fromEntries(
			savedSessions(userId).map((session) => [session.name, session.endTime]),
		);

	it("finishes imported open sessions at their start time when a workout is already in progress", async () => {
		await addSession(database.db, {
			id: "active",
			userId: "user_1",
			name: "Active",
			startTime: new Date("2026-04-01T09:00:00.000Z"),
			endTime: null,
			groups: [[{ exerciseId: "ex_1", order: 0, completed: false }]],
		});

		importJson("user_1", {
			sessions: [
				{
					name: "Imported open",
					startTime: "2026-04-02T10:00:00.000Z",
					endTime: null,
					setGroups: [setGroupFor(true), setGroupFor(false)],
				},
				{
					name: "Imported missing end",
					startTime: "2026-04-03T10:00:00.000Z",
					setGroups: [setGroupFor(true)],
				},
				{
					name: "Imported invalid end",
					startTime: "2026-04-04T10:00:00.000Z",
					endTime: "not a date",
					setGroups: [setGroupFor(false)],
				},
			],
		});

		expect(savedSessions("user_1")).toMatchObject([
			{
				id: "active",
				name: "Active",
				startTime: new Date("2026-04-01T09:00:00.000Z"),
				endTime: null,
				setGroups: [{ sets: [{ completed: false }] }],
			},
			{
				name: "Imported open",
				startTime: new Date("2026-04-02T10:00:00.000Z"),
				endTime: new Date("2026-04-02T10:00:00.000Z"),
				setGroups: [
					{ sets: [{ completed: true }] },
					{ sets: [{ completed: false }] },
				],
			},
			{
				name: "Imported missing end",
				startTime: new Date("2026-04-03T10:00:00.000Z"),
				endTime: new Date("2026-04-03T10:00:00.000Z"),
				setGroups: [{ sets: [{ completed: true }] }],
			},
			{
				name: "Imported invalid end",
				startTime: new Date("2026-04-04T10:00:00.000Z"),
				endTime: new Date("2026-04-04T10:00:00.000Z"),
				setGroups: [{ sets: [{ completed: false }] }],
			},
		]);
	});

	it.each([
		{ order: "latest first", indices: [2, 1, 0] },
		{ order: "latest middle", indices: [0, 2, 1] },
		{ order: "latest last", indices: [0, 1, 2] },
	])(
		"keeps only the latest-started open session unfinished ($order)",
		({ indices }) => {
			const starts = [
				new Date("2026-04-01T10:00:00.000Z"),
				new Date("2026-04-02T10:00:00.000Z"),
				new Date("2026-04-03T10:00:00.000Z"),
			];
			const openSessions = [
				{ name: "Earliest", startTime: starts[0].toISOString(), endTime: null },
				{ name: "Middle", startTime: starts[1].toISOString() },
				{
					name: "Latest",
					startTime: starts[2].toISOString(),
					endTime: "not a date",
				},
			];
			importJson("user_1", {
				sessions: indices.map((index) => ({
					...openSessions[index],
					setGroups: [setGroupFor(true)],
				})),
			});

			expect(endTimesByName()).toEqual({
				Earliest: starts[0],
				Middle: starts[1],
				Latest: null,
			});
			expect(savedSets("user_1")).toHaveLength(3);
		},
	);

	it.each([
		{ label: "null", endTime: { endTime: null } },
		{ label: "missing", endTime: {} },
		{ label: "unparseable", endTime: { endTime: "not a date" } },
	])(
		"keeps one open session with $label endTime unfinished when only another user has one in progress",
		async ({ endTime }) => {
			await addSession(database.db, {
				id: "other_active",
				userId: "user_2",
				name: "Other active",
				startTime: START,
				endTime: null,
				groups: [],
			});

			importJson("user_1", {
				sessions: [
					{
						name: "Open",
						startTime: START.toISOString(),
						...endTime,
						setGroups: [setGroupFor(false)],
					},
				],
			});

			expect(savedSessions("user_1")).toMatchObject([
				{
					name: "Open",
					startTime: START,
					endTime: null,
					setGroups: [{ sets: [{ completed: false }] }],
				},
			]);
		},
	);

	it("keeps the first open session unfinished on a start time tie, including unparseable start times", () => {
		importJson("user_1", {
			sessions: [
				{ name: "First", startTime: "not a date", endTime: null },
				{ name: "Second", startTime: NOW.toISOString(), endTime: null },
				{ name: "Third", startTime: "also invalid" },
			],
		});

		const sessions = Object.fromEntries(
			savedSessions("user_1").map((session) => [
				session.name,
				{ startTime: session.startTime, endTime: session.endTime },
			]),
		);
		expect(sessions).toEqual({
			First: { startTime: NOW, endTime: null },
			Second: { startTime: NOW, endTime: NOW },
			Third: { startTime: NOW, endTime: NOW },
		});
	});

	it("compares stored start times when an open session's startTime falls back to now", async () => {
		const earlier = new Date("2026-04-01T10:00:00.000Z");
		const later = new Date("2026-06-01T10:00:00.000Z");

		importJson("user_1", {
			sessions: [
				{ name: "Earlier", startTime: earlier.toISOString(), endTime: null },
				{ name: "Unparseable", startTime: "not a date", endTime: null },
			],
		});
		expect(endTimesByName()).toEqual({ Earlier: earlier, Unparseable: null });

		database.reset();
		await seedReferenceData(database.db);
		importJson("user_1", {
			sessions: [
				{ name: "Unparseable", startTime: "not a date", endTime: null },
				{ name: "Later", startTime: later.toISOString(), endTime: null },
			],
		});
		expect(endTimesByName()).toEqual({ Unparseable: NOW, Later: null });
	});

	it("leaves valid finished sessions unchanged even when they start after the open session", () => {
		const openStart = new Date("2026-04-01T10:00:00.000Z");
		const finishedStart = new Date("2026-04-05T10:00:00.000Z");
		const finishedEnd = new Date("2026-04-05T11:00:00.000Z");

		importJson("user_1", {
			sessions: [
				{
					name: "Finished",
					startTime: finishedStart.toISOString(),
					endTime: finishedEnd.toISOString(),
					setGroups: [setGroupFor(true)],
				},
				{
					name: "Open",
					startTime: openStart.toISOString(),
					endTime: null,
					setGroups: [setGroupFor(false)],
				},
			],
		});

		expect(savedSessions("user_1")).toMatchObject([
			{
				name: "Finished",
				startTime: finishedStart,
				endTime: finishedEnd,
				setGroups: [{ sets: [{ completed: true }] }],
			},
			{
				name: "Open",
				startTime: openStart,
				endTime: null,
				setGroups: [{ sets: [{ completed: false }] }],
			},
		]);
	});

	it("applies the rule to CSV sessions with overflowing durations while keeping blank duration finished", () => {
		const earlier = "2026-04-01T10:00:00.000Z";
		const latest = "2026-04-03T10:00:00.000Z";
		const blank = "2026-04-04T10:00:00.000Z";

		importCsv(
			"user_1",
			"Date,Workout Name,Duration,Exercise",
			`${earlier},Earlier open,999999999999999,ex_1`,
			`${latest},Latest open,999999999999999,ex_1`,
			`${blank},Blank duration,,ex_1`,
		);

		expect(endTimesByName()).toEqual({
			"Earlier open": new Date(earlier),
			"Latest open": null,
			"Blank duration": new Date(blank),
		});
	});
});
