import { describe, expect, it } from "vitest";
import {
	bulkEditSetGroupSchema,
	createSetGroupSchema,
	reorderSetGroupsSchema,
	replaceExerciseSchema,
	updateSetGroupSchema,
} from "./set-group";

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
	it("rejects unknown set group types", () => {
		expect(updateSetGroupSchema.safeParse({ type: "DROPSET" }).success).toBe(
			false,
		);
	});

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

describe("reorderSetGroupsSchema", () => {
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
});
