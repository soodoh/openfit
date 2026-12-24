import { describe, expect, it } from "vitest";
import {
	createSessionSchema,
	finishSessionSchema,
	sessionListQuerySchema,
	updateSessionSchema,
} from "./session";

describe("sessionListQuerySchema", () => {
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
