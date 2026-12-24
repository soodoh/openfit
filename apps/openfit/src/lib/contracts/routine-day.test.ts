import { describe, expect, it } from "vitest";
import {
	createRoutineDaySchema,
	routineDaysListQuerySchema,
	updateRoutineDaySchema,
} from "./routine-day";

describe("routineDaysListQuerySchema", () => {
	it("parses a page size and defaults to no search", () => {
		expect(routineDaysListQuerySchema.parse({ limit: "12" })).toEqual({
			search: "",
			limit: 12,
		});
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
