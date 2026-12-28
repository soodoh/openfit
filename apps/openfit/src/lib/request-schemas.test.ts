import { describe, expect, it } from "vitest";
import { MAX_IMPORT_CONTENT_BYTES } from "@/lib/import-limit";
import {
	adminExerciseListQuerySchema,
	adminLookupDeleteQuerySchema,
	adminLookupListQuerySchema,
	adminLookupMutationSchema,
	adminUserListQuerySchema,
	adminUserRoleUpdateSchema,
	createGymSchema,
	exerciseSearchQuerySchema,
	exercisesListQuerySchema,
	exportQuerySchema,
	importDataSchema,
	lastPerformanceQuerySchema,
	similarExercisesQuerySchema,
	todayWorkoutsQuerySchema,
	updateGymSchema,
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

	it.each([
		{ bodyWeight: 80.5, bodyWeightUnit: "kg" },
		{ bodyWeight: null, bodyWeightUnit: null },
	])("accepts a body weight update of $bodyWeight", (body) => {
		expect(updateUserProfileSchema.parse(body)).toEqual(body);
	});

	it.each([
		{ bodyWeight: 80 },
		{ bodyWeightUnit: "kg" },
		{ theme: "dark", bodyWeight: 0, bodyWeightUnit: "kg" },
	])("rejects the body weight update %j", (body) => {
		expect(updateUserProfileSchema.safeParse(body).success).toBe(false);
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

	it("parses a search for an unassisted version", () => {
		expect(
			exerciseSearchQuerySchema.parse({
				unassistedVersionFor: "shared",
				exclude: " band ",
			}),
		).toEqual({
			q: "",
			unassistedVersionFor: "shared",
			exclude: "band",
			limit: 20,
		});
		expect(
			exerciseSearchQuerySchema.safeParse({ unassistedVersionFor: "any" })
				.success,
		).toBe(false);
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
		expect(MAX_IMPORT_CONTENT_BYTES).toBe(50 * 1024 * 1024);
		expect(
			importDataSchema.safeParse({
				format: "csv",
				content: "a".repeat(MAX_IMPORT_CONTENT_BYTES),
			}).success,
		).toBe(true);
		// Two bytes each, so the limit counts bytes and not characters.
		expect(
			importDataSchema.safeParse({
				format: "csv",
				content: "é".repeat(MAX_IMPORT_CONTENT_BYTES / 2 + 1),
			}).error?.issues,
		).toMatchObject([
			{ message: "Import content exceeds maximum allowed size of 50MB" },
		]);
	});
});
