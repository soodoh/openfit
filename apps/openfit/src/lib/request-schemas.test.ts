import { describe, expect, it } from "vitest";
import {
	adminExerciseListQuerySchema,
	adminLookupDeleteQuerySchema,
	adminLookupListQuerySchema,
	adminLookupMutationSchema,
	adminUserListQuerySchema,
	adminUserRoleUpdateSchema,
	bulkEditSetGroupSchema,
	createAdminExerciseSchema,
	createGymSchema,
	createRoutineDaySchema,
	createRoutineSchema,
	createSessionSchema,
	createSetGroupSchema,
	createSetSchema,
	createUserExerciseSchema,
	exerciseSearchQuerySchema,
	exercisesListQuerySchema,
	exportQuerySchema,
	finishSessionSchema,
	importDataSchema,
	lastPerformanceQuerySchema,
	MAX_IMPORT_CONTENT_BYTES,
	reorderSetGroupsSchema,
	reorderSetsSchema,
	replaceExerciseSchema,
	routineDaysListQuerySchema,
	routinesListQuerySchema,
	sessionListQuerySchema,
	similarExercisesQuerySchema,
	todayWorkoutsQuerySchema,
	updateAdminExerciseSchema,
	updateGymSchema,
	updateRoutineDaySchema,
	updateRoutineSchema,
	updateSessionSchema,
	updateSetGroupSchema,
	updateSetSchema,
	updateUserExerciseSchema,
	updateUserProfileSchema,
	uploadDeleteQuerySchema,
} from "./request-schemas";

describe("adminUserRoleUpdateSchema", () => {
	it("accepts valid roles", () => {
		expect(adminUserRoleUpdateSchema.safeParse({ role: "ADMIN" }).success).toBe(
			true,
		);
	});

	it("trims role values before validation", () => {
		expect(adminUserRoleUpdateSchema.parse({ role: " ADMIN " })).toEqual({
			role: "ADMIN",
		});
	});

	it("rejects invalid roles", () => {
		expect(adminUserRoleUpdateSchema.safeParse({ role: "ROOT" }).success).toBe(
			false,
		);
	});
});

describe("updateUserProfileSchema", () => {
	it("accepts valid theme and default ids", () => {
		expect(
			updateUserProfileSchema.safeParse({
				theme: "dark",
				defaultGymId: "gym_123",
			}).success,
		).toBe(true);
	});

	it("accepts clearing the default gym with null", () => {
		expect(
			updateUserProfileSchema.safeParse({
				defaultGymId: null,
			}).success,
		).toBe(true);
	});

	it("rejects invalid theme values", () => {
		expect(
			updateUserProfileSchema.safeParse({ theme: "midnight" }).success,
		).toBe(false);
	});

	it("accepts light theme updates", () => {
		expect(
			updateUserProfileSchema.parse({
				theme: "light",
			}),
		).toEqual({
			theme: "light",
		});
	});

	it("rejects empty profile updates", () => {
		expect(updateUserProfileSchema.safeParse({}).success).toBe(false);
	});
});

describe("adminLookupMutationSchema", () => {
	it("accepts valid lookup mutations", () => {
		expect(
			adminLookupMutationSchema.safeParse({
				type: "equipment",
				name: "Kettlebell",
			}).success,
		).toBe(true);
	});

	it("rejects unknown lookup types", () => {
		expect(
			adminLookupMutationSchema.safeParse({
				type: "bad-type",
				name: "Whatever",
			}).success,
		).toBe(false);
	});

	it("accepts alternate lookup types", () => {
		expect(
			adminLookupMutationSchema.parse({
				type: "categories",
				name: "Back",
			}),
		).toEqual({
			type: "categories",
			name: "Back",
		});
	});
});

describe("query schemas", () => {
	it("parses exercise list filters and pagination", () => {
		expect(
			exercisesListQuerySchema.safeParse({
				cursor: "25",
				limit: "40",
				search: " bench ",
				equipmentIds: ["barbell", "rack"],
				level: "beginner",
			}).data,
		).toEqual({
			cursor: 25,
			limit: 40,
			search: "bench",
			equipmentIds: ["barbell", "rack"],
			level: "beginner",
		});
	});

	it("rejects invalid exercise query limits", () => {
		expect(
			exercisesListQuerySchema.safeParse({
				limit: "0",
			}).success,
		).toBe(false);
	});

	it("normalizes blank query strings and optional arrays", () => {
		expect(
			exercisesListQuerySchema.parse({
				cursor: "",
				limit: "",
				search: " bench ",
				equipmentId: " ",
				equipmentIds: "barbell",
				level: " beginner ",
				categoryId: " category_1 ",
				primaryMuscleId: " muscle_1 ",
			}),
		).toEqual({
			limit: 20,
			search: "bench",
			equipmentIds: ["barbell"],
			level: "beginner",
			categoryId: "category_1",
			primaryMuscleId: "muscle_1",
		});
	});

	it("rejects invalid optional cursor values", () => {
		expect(
			exercisesListQuerySchema.safeParse({
				cursor: "abc",
			}).success,
		).toBe(false);
	});

	it("rejects invalid non-optional integer query values", () => {
		expect(
			adminUserListQuerySchema.safeParse({
				pageSize: "abc",
			}).success,
		).toBe(false);
	});

	it("accepts blank optional level filters", () => {
		expect(
			exercisesListQuerySchema.parse({
				level: " ",
			}),
		).toEqual({
			limit: 20,
			search: "",
		});
	});

	it("parses exercise search params with defaults", () => {
		expect(exerciseSearchQuerySchema.parse({})).toEqual({
			q: "",
			limit: 20,
		});
	});

	it("accepts single-value array query params", () => {
		expect(
			exerciseSearchQuerySchema.parse({
				q: " pull ",
				equipmentIds: "barbell",
			}),
		).toEqual({
			q: "pull",
			equipmentIds: ["barbell"],
			limit: 20,
		});
	});

	it("requires primary muscle ids to be arrays of non-empty ids", () => {
		expect(
			similarExercisesQuerySchema.safeParse({
				primaryMuscleIds: [""],
			}).success,
		).toBe(false);
	});

	it("normalizes optional similar-exercise params", () => {
		expect(
			similarExercisesQuerySchema.parse({
				q: " push ",
				equipmentIds: "barbell",
				primaryMuscleIds: "chest",
				exclude: " ",
			}),
		).toEqual({
			q: "push",
			equipmentIds: ["barbell"],
			primaryMuscleIds: ["chest"],
			limit: 20,
		});
	});

	it("parses routine search params", () => {
		expect(
			routinesListQuerySchema.parse({
				cursor: "10",
				search: " push ",
			}),
		).toEqual({
			cursor: 10,
			limit: 20,
			search: "push",
		});
		expect(routineDaysListQuerySchema.parse({ limit: "12" })).toEqual({
			search: "",
			limit: 12,
		});
	});

	it("allows empty session date filters", () => {
		expect(sessionListQuerySchema.parse({})).toEqual({});
	});

	it("requires session date filters to be provided together", () => {
		expect(
			sessionListQuerySchema.safeParse({
				startDate: "123",
			}).success,
		).toBe(false);
		expect(
			sessionListQuerySchema.parse({
				startDate: "123",
				endDate: "456",
			}),
		).toEqual({
			startDate: 123,
			endDate: 456,
		});
	});

	it("validates admin lookup queries", () => {
		expect(
			adminLookupListQuerySchema.parse({
				type: "equipment",
				page: "2",
				pageSize: "25",
				search: " rack ",
			}),
		).toEqual({
			type: "equipment",
			page: 2,
			pageSize: 25,
			search: "rack",
		});
		expect(adminLookupDeleteQuerySchema.safeParse({}).error?.issues).toEqual([
			expect.objectContaining({ message: "Type is required", path: ["type"] }),
		]);
	});

	it("rejects blank admin lookup types", () => {
		expect(
			adminLookupDeleteQuerySchema.safeParse({
				type: " ",
			}).success,
		).toBe(false);
	});

	it("caps admin pagination to valid integer ranges", () => {
		expect(
			adminUserListQuerySchema.safeParse({
				page: "0",
			}).success,
		).toBe(false);
		expect(
			adminExerciseListQuerySchema.safeParse({
				pageSize: "101",
			}).success,
		).toBe(false);
	});

	it("requires a filename for upload deletion", () => {
		expect(uploadDeleteQuerySchema.safeParse({}).success).toBe(false);
		expect(
			uploadDeleteQuerySchema.parse({
				filename: "exercise.webp",
			}),
		).toEqual({
			filename: "exercise.webp",
		});
	});
});

describe("gym schemas", () => {
	it("accepts gym creation payloads", () => {
		expect(
			createGymSchema.safeParse({
				name: "Garage Gym",
				equipmentIds: ["barbell", "rack"],
			}).success,
		).toBe(true);
	});

	it("rejects empty gym names on update", () => {
		expect(updateGymSchema.safeParse({ name: "" }).success).toBe(false);
	});
});

describe("routine schemas", () => {
	it("accepts routine creation payloads", () => {
		expect(
			createRoutineSchema.safeParse({
				name: "Push Day",
				description: "Chest, shoulders, triceps",
			}).success,
		).toBe(true);
	});

	it("rejects empty routine updates", () => {
		expect(updateRoutineSchema.safeParse({}).success).toBe(false);
	});
});

describe("routine day schemas", () => {
	it("accepts valid routine day payloads", () => {
		expect(
			createRoutineDaySchema.safeParse({
				routineId: "routine_123",
				description: "Upper body focus",
				weekdays: [1, 3, 5],
			}).success,
		).toBe(true);
	});

	it("rejects invalid weekdays", () => {
		expect(
			createRoutineDaySchema.safeParse({
				routineId: "routine_123",
				description: "Upper body focus",
				weekdays: [7],
			}).success,
		).toBe(false);
	});

	it("rejects empty routine day updates", () => {
		expect(updateRoutineDaySchema.safeParse({}).success).toBe(false);
	});
});

describe("exercise schemas", () => {
	it("accepts valid admin exercise payloads", () => {
		expect(
			createAdminExerciseSchema.safeParse({
				name: "Bench Press",
				level: "beginner",
				force: "push",
				mechanic: "compound",
				categoryId: "category_123",
				primaryMuscleIds: ["chest"],
				secondaryMuscleIds: ["triceps"],
				instructions: ["Lie on the bench", "Press the barbell upward"],
				imageUrls: ["/api/uploads/bench.webp"],
			}).success,
		).toBe(true);
	});

	it("accepts alternate exercise enum values", () => {
		expect(
			createUserExerciseSchema.parse({
				name: "Pull Up",
				categoryId: "category_123",
				force: "pull",
				level: "intermediate",
				mechanic: "isolation",
				primaryMuscleIds: ["lats"],
			}),
		).toEqual({
			name: "Pull Up",
			categoryId: "category_123",
			force: "pull",
			level: "intermediate",
			mechanic: "isolation",
			primaryMuscleIds: ["lats"],
		});
	});

	it("accepts the remaining exercise enum values", () => {
		expect(
			updateUserExerciseSchema.parse({
				name: "Static Hold",
				force: "static",
				level: "expert",
			}),
		).toEqual({
			name: "Static Hold",
			force: "static",
			level: "expert",
		});
	});

	it("rejects invalid admin exercise levels", () => {
		expect(
			createAdminExerciseSchema.safeParse({
				name: "Bench Press",
				level: "elite",
				categoryId: "category_123",
			}).success,
		).toBe(false);
	});

	it("accepts valid user exercise updates", () => {
		expect(
			updateUserExerciseSchema.safeParse({
				name: "Incline Bench Press",
				primaryMuscleIds: ["chest"],
			}).success,
		).toBe(true);
	});

	it("rejects empty exercise updates", () => {
		expect(updateAdminExerciseSchema.safeParse({}).success).toBe(false);
		expect(updateUserExerciseSchema.safeParse({}).success).toBe(false);
	});

	it("accepts valid user exercise creation payloads and requires primary muscles", () => {
		expect(
			createUserExerciseSchema.safeParse({
				name: "Push Up",
				categoryId: "category_123",
				level: "beginner",
				primaryMuscleIds: ["chest"],
				instructions: ["Get into plank position"],
			}).success,
		).toBe(true);
		expect(
			createUserExerciseSchema.safeParse({
				name: "Push Up",
				categoryId: "category_123",
				level: "beginner",
				primaryMuscleIds: [],
			}).success,
		).toBe(false);
	});
});

describe("session schemas", () => {
	it("accepts valid session creation payloads", () => {
		expect(
			createSessionSchema.safeParse({
				name: "Morning Workout",
				notes: "Felt good",
				startTime: Date.now(),
				endTime: Date.now() + 1_000,
				impression: 4,
				templateId: "routine_day_123",
			}).success,
		).toBe(true);
	});

	it("rejects out-of-range session ratings", () => {
		expect(
			createSessionSchema.safeParse({
				name: "Morning Workout",
				impression: 6,
			}).success,
		).toBe(false);
	});

	it("accepts timestamp strings in session payloads", () => {
		expect(
			createSessionSchema.parse({
				startTime: "1700000000000",
				endTime: "1700000001000",
			}),
		).toEqual({
			startTime: "1700000000000",
			endTime: "1700000001000",
		});
	});

	it("accepts valid session updates", () => {
		expect(
			updateSessionSchema.safeParse({
				notes: "Updated note",
				impression: 3,
			}).success,
		).toBe(true);
	});

	it("rejects empty session updates", () => {
		expect(updateSessionSchema.safeParse({}).success).toBe(false);
	});

	it.each([
		{},
		{ impression: null },
		{ impression: 4, routine: { action: "update" } },
		{ routine: { action: "create" } },
		{ routine: { action: "create", name: "" } },
	])("accepts finishing a session with %o", (fields) => {
		const payload = { endTime: 1_775_991_600_000, notes: "", ...fields };
		expect(finishSessionSchema.parse(payload)).toEqual(payload);
	});

	it.each([
		{ endTime: undefined },
		{ endTime: 0 },
		{ endTime: Number.MAX_SAFE_INTEGER },
		{ notes: undefined },
		{ impression: 6 },
		{ routine: { action: "delete" } },
		{ routine: { action: "create", name: 42 } },
	])("rejects finishing a session with %o", (fields) => {
		const payload = { endTime: 1_775_991_600_000, notes: "", ...fields };
		expect(finishSessionSchema.safeParse(payload).success).toBe(false);
	});
});

describe("createSetGroupSchema", () => {
	it("requires either sessionId or routineDayId", () => {
		expect(
			createSetGroupSchema.safeParse({
				exerciseId: "exercise_123",
			}).success,
		).toBe(false);
	});

	it("rejects a set group for both a session and a routine day", () => {
		expect(
			createSetGroupSchema.safeParse({
				sessionId: "session_123",
				routineDayId: "routine_day_123",
				exerciseId: "exercise_123",
			}).success,
		).toBe(false);
	});

	it("accepts routine-day-backed set groups", () => {
		expect(
			createSetGroupSchema.parse({
				routineDayId: "routine_day_123",
				exerciseId: "exercise_123",
				type: " SUPERSET ",
			}),
		).toEqual({
			routineDayId: "routine_day_123",
			exerciseId: "exercise_123",
			type: "SUPERSET",
		});
	});

	it("rejects invalid set counts", () => {
		expect(
			createSetGroupSchema.safeParse({
				sessionId: "session_123",
				exerciseId: "exercise_123",
				numSets: 0,
			}).success,
		).toBe(false);
	});
});

describe("updateSetGroupSchema", () => {
	it("accepts valid group updates", () => {
		expect(
			updateSetGroupSchema.safeParse({
				type: "SUPERSET",
				comment: "Pair these exercises together",
			}).success,
		).toBe(true);
	});

	it("rejects empty payloads", () => {
		expect(updateSetGroupSchema.safeParse({}).success).toBe(false);
	});

	it("accepts normal group updates", () => {
		expect(
			updateSetGroupSchema.parse({
				type: " NORMAL ",
			}),
		).toEqual({
			type: "NORMAL",
		});
	});
});

describe("bulkEditSetGroupSchema", () => {
	it("accepts at least one numeric bulk-edit field", () => {
		expect(
			bulkEditSetGroupSchema.parse({
				reps: 8,
			}),
		).toEqual({
			reps: 8,
		});
	});

	it("accepts fractional weights and rejects negative or non-finite weights", () => {
		expect(
			bulkEditSetGroupSchema.parse({
				weight: 62.5,
			}),
		).toEqual({
			weight: 62.5,
		});
		expect(bulkEditSetGroupSchema.safeParse({ weight: -2.5 }).success).toBe(
			false,
		);
		expect(
			bulkEditSetGroupSchema.safeParse({ weight: Number.POSITIVE_INFINITY })
				.success,
		).toBe(false);
	});

	it("accepts valid nullable rpe values and rejects out-of-range rpe", () => {
		expect(bulkEditSetGroupSchema.parse({ rpe: 8.5 })).toEqual({ rpe: 8.5 });
		expect(bulkEditSetGroupSchema.parse({ rpe: null })).toEqual({ rpe: null });
		expect(bulkEditSetGroupSchema.safeParse({ rpe: 0.5 }).success).toBe(false);
		expect(bulkEditSetGroupSchema.safeParse({ rpe: 10.5 }).success).toBe(false);
	});
});

describe("replaceExerciseSchema", () => {
	it("requires an exercise id", () => {
		expect(replaceExerciseSchema.safeParse({}).success).toBe(false);
	});
});

describe("createSetSchema", () => {
	it("accepts valid set payloads", () => {
		expect(
			createSetSchema.safeParse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				type: "WARMUP",
				reps: 10,
				weight: 135,
				restTime: 90,
			}).success,
		).toBe(true);
	});

	it("rejects negative reps", () => {
		expect(
			createSetSchema.safeParse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				reps: -1,
			}).success,
		).toBe(false);
	});

	it("trims set types before validation", () => {
		expect(
			createSetSchema.parse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				type: " WARMUP ",
			}),
		).toEqual({
			setGroupId: "set_group_123",
			exerciseId: "exercise_123",
			type: "WARMUP",
		});
	});

	it("accepts alternate set types", () => {
		expect(
			createSetSchema.parse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				type: " FAILURE ",
			}),
		).toEqual({
			setGroupId: "set_group_123",
			exerciseId: "exercise_123",
			type: "FAILURE",
		});
	});
	it("accepts fractional weights and rejects negative or non-finite weights", () => {
		expect(
			createSetSchema.parse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				weight: 12.5,
			}),
		).toEqual({
			setGroupId: "set_group_123",
			exerciseId: "exercise_123",
			weight: 12.5,
		});
		expect(
			createSetSchema.safeParse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				weight: -1.5,
			}).success,
		).toBe(false);
		expect(
			createSetSchema.safeParse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				weight: Number.POSITIVE_INFINITY,
			}).success,
		).toBe(false);
	});

	it("accepts valid nullable rpe values and rejects out-of-range rpe", () => {
		expect(
			createSetSchema.parse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				rpe: 9,
			}),
		).toEqual({
			setGroupId: "set_group_123",
			exerciseId: "exercise_123",
			rpe: 9,
		});
		expect(
			createSetSchema.parse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				rpe: null,
			}),
		).toEqual({
			setGroupId: "set_group_123",
			exerciseId: "exercise_123",
			rpe: null,
		});
		expect(
			createSetSchema.safeParse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				rpe: 0,
			}).success,
		).toBe(false);
		expect(
			createSetSchema.safeParse({
				setGroupId: "set_group_123",
				exerciseId: "exercise_123",
				rpe: 11,
			}).success,
		).toBe(false);
	});
});

describe("updateSetSchema", () => {
	it("accepts valid set updates", () => {
		expect(
			updateSetSchema.safeParse({
				type: "DROPSET",
				completed: true,
			}).success,
		).toBe(true);
	});

	it("accepts valid nullable rpe updates and rejects out-of-range rpe", () => {
		expect(updateSetSchema.parse({ rpe: 7.5 })).toEqual({ rpe: 7.5 });
		expect(updateSetSchema.parse({ rpe: null })).toEqual({ rpe: null });
		expect(updateSetSchema.safeParse({ rpe: 0.5 }).success).toBe(false);
		expect(updateSetSchema.safeParse({ rpe: 10.5 }).success).toBe(false);
	});

	it("accepts fractional weights and rejects negative or non-finite weights", () => {
		expect(
			updateSetSchema.parse({
				weight: 62.5,
			}),
		).toEqual({
			weight: 62.5,
		});
		expect(updateSetSchema.safeParse({ weight: -0.5 }).success).toBe(false);
		expect(
			updateSetSchema.safeParse({ weight: Number.POSITIVE_INFINITY }).success,
		).toBe(false);
	});

	it("rejects empty set updates", () => {
		expect(updateSetSchema.safeParse({}).success).toBe(false);
	});

	it("accepts false completion flags", () => {
		expect(
			updateSetSchema.parse({
				completed: false,
			}),
		).toEqual({
			completed: false,
		});
	});
});

describe("reorder schemas", () => {
	it("requires at least one set group id", () => {
		expect(reorderSetGroupsSchema.safeParse({ setGroupIds: [] }).success).toBe(
			false,
		);
	});

	it("accepts non-empty set group ordering", () => {
		expect(
			reorderSetGroupsSchema.parse({
				setGroupIds: ["group_1", "group_2"],
			}),
		).toEqual({
			setGroupIds: ["group_1", "group_2"],
		});
	});

	it("requires a parent set group id when reordering sets", () => {
		expect(reorderSetsSchema.safeParse({ setIds: ["set_123"] }).success).toBe(
			false,
		);
	});

	it("accepts set reordering with a parent set group", () => {
		expect(
			reorderSetsSchema.parse({
				setGroupId: "group_1",
				setIds: ["set_1", "set_2"],
			}),
		).toEqual({
			setGroupId: "group_1",
			setIds: ["set_1", "set_2"],
		});
	});
});

describe("todayWorkoutsQuerySchema", () => {
	it("accepts optional weekday 0..6 and rejects out-of-range values", () => {
		expect(todayWorkoutsQuerySchema.parse({})).toEqual({ weekday: undefined });
		expect(todayWorkoutsQuerySchema.parse({ weekday: "0" })).toEqual({
			weekday: 0,
		});
		expect(todayWorkoutsQuerySchema.parse({ weekday: "6" })).toEqual({
			weekday: 6,
		});
		expect(todayWorkoutsQuerySchema.safeParse({ weekday: "-1" }).success).toBe(
			false,
		);
		expect(todayWorkoutsQuerySchema.safeParse({ weekday: "7" }).success).toBe(
			false,
		);
	});
});

describe("lastPerformanceQuerySchema", () => {
	it("parses comma-separated exerciseIds, deduplicates, and trims", () => {
		expect(
			lastPerformanceQuerySchema.parse({
				exerciseIds: " ex-1, ex-2 , ex-1 , ",
				excludeSessionId: " sess-1 ",
			}),
		).toEqual({
			exerciseIds: ["ex-1", "ex-2"],
			excludeSessionId: "sess-1",
		});
	});

	it("accepts array inputs and missing/empty parameters", () => {
		expect(lastPerformanceQuerySchema.parse({})).toEqual({
			exerciseIds: [],
			excludeSessionId: undefined,
		});
		expect(
			lastPerformanceQuerySchema.parse({
				exerciseIds: ["ex-1,ex-2", "ex-2", "ex-3"],
				excludeSessionId: "   ",
			}),
		).toEqual({
			exerciseIds: ["ex-1", "ex-2", "ex-3"],
			excludeSessionId: undefined,
		});
	});

	it("rejects more than 50 unique exerciseIds and non-string entries", () => {
		const tooMany = Array.from(
			{ length: 51 },
			(_, index) => `ex-${index}`,
		).join(",");
		expect(
			lastPerformanceQuerySchema.safeParse({ exerciseIds: tooMany }).success,
		).toBe(false);
		expect(
			lastPerformanceQuerySchema.safeParse({ exerciseIds: [123] }).success,
		).toBe(false);
	});
});

describe("exportQuerySchema and importDataSchema", () => {
	it("defaults export format to json and validates csv", () => {
		expect(exportQuerySchema.parse({})).toEqual({ format: "json" });
		expect(exportQuerySchema.parse({ format: " " })).toEqual({
			format: "json",
		});
		expect(exportQuerySchema.parse({ format: "csv" })).toEqual({
			format: "csv",
		});
		expect(exportQuerySchema.safeParse({ format: "xml" }).success).toBe(false);
	});

	it("validates import payload format, non-empty content, and size limit", () => {
		expect(
			importDataSchema.parse({ format: "json", content: '{"version":1}' }),
		).toEqual({ format: "json", content: '{"version":1}' });
		expect(
			importDataSchema.safeParse({ format: "csv", content: "" }).success,
		).toBe(false);
		expect(
			importDataSchema.safeParse({
				format: "csv",
				content: "a".repeat(MAX_IMPORT_CONTENT_BYTES + 1),
			}).success,
		).toBe(false);
	});
});
