import { describe, expect, it } from "vitest";
import {
	createSetSchema,
	reorderSetsSchema,
	restoreSetSchema,
	updateSetSchema,
} from "./set";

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

	it.each(["SUPERSET", "warmup", "", null, 1])(
		"rejects the unknown set type %o",
		(type) => {
			expect(
				createSetSchema.safeParse({
					setGroupId: "set_group_123",
					exerciseId: "exercise_123",
					type,
				}).success,
			).toBe(false);
		},
	);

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

describe("restoreSetSchema", () => {
	const payload = {
		owner: { type: "session", id: "session_123" },
		setGroup: {
			id: "set_group_123",
			type: "SUPERSET",
			comment: null,
			position: 0,
		},
		set: {
			id: "set_123",
			exerciseId: "exercise_123",
			type: "WARMUP",
			reps: 10,
			repetitionUnitId: "reps",
			weight: 135,
			weightUnitId: "lb",
			restTime: 90,
			rpe: null,
			completed: true,
			position: 1,
		},
	};

	it("accepts a set as it was before the delete", () => {
		expect(restoreSetSchema.parse(payload)).toEqual(payload);
	});

	it.each(Object.keys(payload.set))("requires the set's %s", (field) => {
		expect(
			restoreSetSchema.safeParse({
				...payload,
				set: { ...payload.set, [field]: undefined },
			}).success,
		).toBe(false);
	});
});

describe("reorderSetsSchema", () => {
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
