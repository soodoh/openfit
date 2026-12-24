import { describe, expect, it } from "vitest";
import {
	createSetSchema,
	restoreSetSchema,
	updateSetSchema,
} from "@/lib/contracts/set";
import { bulkEditSetGroupSchema } from "@/lib/contracts/set-group";
import { parseSetInput, type SetInputField } from "@/lib/set-input";

describe("parseSetInput", () => {
	it.each<[SetInputField, string, number]>([
		["reps", "0", 0],
		["reps", "12", 12],
		["reps", " 8 ", 8],
		["weight", "0", 0],
		["weight", "135", 135],
		["weight", "62.5", 62.5],
		["weight", "62,5", 62.5],
		["weight", "62.", 62],
		["weight", ",5", 0.5],
		["weight", " 100 ", 100],
	])("reads %s %j as %d", (field, entry, value) => {
		expect(parseSetInput(entry, field)).toBe(value);
	});

	it.each<[SetInputField, string]>([
		["reps", ""],
		["reps", "  "],
		["reps", "-5"],
		["reps", "abc"],
		["reps", "12x"],
		["reps", "1.5"],
		["reps", "1,5"],
		["reps", "12."],
		["reps", "1e3"],
		["weight", ""],
		["weight", "  "],
		["weight", "-5"],
		["weight", "abc"],
		["weight", "12x"],
		["weight", "."],
		["weight", "1.2.3"],
		["weight", "1,234.5"],
		["weight", "1 000"],
		["weight", "1e3"],
		["weight", "Infinity"],
		// Too large to hold exactly, or at all.
		["reps", "9007199254740992"],
		["weight", "9".repeat(400)],
	])("rejects %s %j", (field, entry) => {
		expect(parseSetInput(entry, field)).toBeUndefined();
	});
});

/** Every request that saves a set's reps or weight, given one value of each. */
function requests(values: { reps: number; weight: number }) {
	return {
		create: createSetSchema.safeParse({
			setGroupId: "group",
			exerciseId: "exercise",
			...values,
		}),
		update: updateSetSchema.safeParse(values),
		restore: restoreSetSchema.safeParse({
			owner: { type: "session", id: "session" },
			setGroup: { id: "group", type: "NORMAL", comment: null, position: 0 },
			set: {
				id: "set",
				exerciseId: "exercise",
				type: "NORMAL",
				repetitionUnitId: "reps",
				weightUnitId: "lb",
				restTime: 0,
				rpe: null,
				completed: false,
				position: 0,
				...values,
			},
		}),
		bulkEdit: bulkEditSetGroupSchema.safeParse(values),
	};
}

describe("set request schemas", () => {
	it.each([
		["0", "0"],
		["12", "62,5"],
		["9007199254740991", "9".repeat(308)],
		["1000000000000", "0.0000001"],
	])("accept the parsed reps %s and weight %s", (reps, weight) => {
		const values = {
			reps: parseSetInput(reps, "reps"),
			weight: parseSetInput(weight, "weight"),
		};
		if (values.reps === undefined || values.weight === undefined) {
			throw new Error("The parser rejected an entry");
		}

		const results = requests({ reps: values.reps, weight: values.weight });

		for (const [name, result] of Object.entries(results)) {
			expect(result.error, name).toBeUndefined();
		}
	});

	it.each([
		{ reps: -1, weight: 0 },
		{ reps: 1.5, weight: 0 },
		{ reps: 0, weight: -0.5 },
		{ reps: 9007199254740992, weight: 0 },
		{ reps: 0, weight: Number.POSITIVE_INFINITY },
	])("refuse reps $reps with weight $weight", (values) => {
		for (const [name, result] of Object.entries(requests(values))) {
			expect(result.success, name).toBe(false);
		}
	});
});
