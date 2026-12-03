import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	requireAuth: vi.fn(),
	findFirstSession: vi.fn(),
	findManySetGroups: vi.fn(),
	transaction: vi.fn(),
	txInsert: vi.fn(),
	txInsertValues: vi.fn(),
	nanoid: vi.fn(),
	asc: vi.fn((value) => ({ type: "asc", value })),
	eq: vi.fn((left, right) => ({ type: "eq", left, right })),
	schema: {
		workoutSessions: {
			id: "workout_sessions.id",
		},
		routines: {
			id: "routines.id",
		},
		routineDays: {
			id: "routine_days.id",
		},
		workoutSetGroups: {
			sessionId: "workout_set_groups.session_id",
			order: "workout_set_groups.order",
		},
		workoutSets: {
			order: "workout_sets.order",
		},
	},
}));

vi.mock("drizzle-orm", () => ({
	asc: mocks.asc,
	eq: mocks.eq,
}));

vi.mock("nanoid", () => ({
	nanoid: mocks.nanoid,
}));

vi.mock("@/db", () => ({
	db: {
		query: {
			workoutSessions: {
				findFirst: mocks.findFirstSession,
			},
			workoutSetGroups: {
				findMany: mocks.findManySetGroups,
			},
		},
		transaction: mocks.transaction,
	},
}));

vi.mock("@/db/schema", () => ({
	schema: mocks.schema,
}));

vi.mock("@/lib/auth-middleware", () => ({
	requireAuth: mocks.requireAuth,
}));

import SaveAsRoutineRoute from "@/routes/api/sessions.$id.save-as-routine";

const handlers = SaveAsRoutineRoute.options.server?.handlers as {
	POST: (args: {
		request: Request;
		params: Record<string, string>;
	}) => Promise<Response>;
};

describe("POST /api/sessions/:id/save-as-routine", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_123" } });
		mocks.findFirstSession.mockResolvedValue({
			id: "session_1",
			userId: "user_123",
			name: "Evening Push",
		});
		mocks.findManySetGroups.mockResolvedValue([]);

		let idCounter = 0;
		mocks.nanoid.mockImplementation(() => {
			idCounter += 1;
			return `generated_${idCounter}`;
		});

		mocks.txInsert.mockReturnValue({ values: mocks.txInsertValues });
		mocks.txInsertValues.mockResolvedValue(undefined);
		mocks.transaction.mockImplementation(
			async (callback: (tx: unknown) => Promise<void>) =>
				callback({
					insert: mocks.txInsert,
				}),
		);
	});

	it("returns the auth response when authentication throws a Response", async () => {
		mocks.requireAuth.mockRejectedValueOnce(
			Response.json({ error: "Unauthorized" }, { status: 401 }),
		);

		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/save-as-routine",
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({}),
				},
			),
			params: { id: "session_1" },
		});

		expect(response.status).toBe(401);
		expect(mocks.findFirstSession).not.toHaveBeenCalled();
	});

	it("falls back to 401 when authentication throws unexpectedly", async () => {
		mocks.requireAuth.mockRejectedValueOnce(new Error("auth error"));

		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/save-as-routine",
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({}),
				},
			),
			params: { id: "session_1" },
		});

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
	});

	it("returns 404 when session is not found", async () => {
		mocks.findFirstSession.mockResolvedValueOnce(null);

		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/missing/save-as-routine",
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({}),
				},
			),
			params: { id: "missing" },
		});

		expect(response.status).toBe(404);
		await expect(response.json()).resolves.toEqual({
			error: "Session not found",
		});
	});

	it("returns 403 when session belongs to another user", async () => {
		mocks.findFirstSession.mockResolvedValueOnce({
			id: "session_1",
			userId: "other_user",
			name: "Evening Push",
		});

		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/save-as-routine",
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({}),
				},
			),
			params: { id: "session_1" },
		});

		expect(response.status).toBe(403);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
	});

	it("returns 400 when request body fails validation", async () => {
		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/save-as-routine",
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ routineName: 123 }),
				},
			),
			params: { id: "session_1" },
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toMatchObject({
			error: "Invalid request body",
		});
	});

	it("creates a routine, routine day, and cloned set groups/sets with provided names", async () => {
		mocks.findManySetGroups.mockResolvedValueOnce([
			{
				id: "sg_1",
				type: "NORMAL",
				order: 0,
				comment: "Controlled tempo",
				sets: [
					{
						id: "set_1",
						exerciseId: "ex_1",
						type: "NORMAL",
						order: 0,
						reps: 12,
						repetitionUnitId: "rep_1",
						weight: 95,
						weightUnitId: "lb_1",
						restTime: 90,
						rpe: 9,
						completed: true,
					},
				],
			},
		]);

		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/save-as-routine",
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						routineName: "  Upper Strength  ",
						dayDescription: "  Push A  ",
					}),
				},
			),
			params: { id: "session_1" },
		});

		expect(response.status).toBe(201);
		await expect(response.json()).resolves.toEqual({
			success: true,
			routineId: "generated_1",
			routineDayId: "generated_2",
		});

		expect(mocks.txInsertValues).toHaveBeenNthCalledWith(1, {
			id: "generated_1",
			userId: "user_123",
			name: "Upper Strength",
		});
		expect(mocks.txInsertValues).toHaveBeenNthCalledWith(2, {
			id: "generated_2",
			routineId: "generated_1",
			userId: "user_123",
			description: "Push A",
		});
		expect(mocks.txInsertValues).toHaveBeenNthCalledWith(3, {
			id: "generated_3",
			userId: "user_123",
			routineDayId: "generated_2",
			sessionId: null,
			type: "NORMAL",
			order: 0,
			comment: "Controlled tempo",
		});
		expect(mocks.txInsertValues).toHaveBeenNthCalledWith(4, {
			id: "generated_4",
			userId: "user_123",
			setGroupId: "generated_3",
			exerciseId: "ex_1",
			type: "NORMAL",
			order: 0,
			reps: 12,
			repetitionUnitId: "rep_1",
			weight: 95,
			weightUnitId: "lb_1",
			restTime: 90,
			rpe: 9,
			completed: false,
		});
	});

	it("falls back to session name when body fields are omitted", async () => {
		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/save-as-routine",
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({}),
				},
			),
			params: { id: "session_1" },
		});

		expect(response.status).toBe(201);
		expect(mocks.txInsertValues).toHaveBeenNthCalledWith(1, {
			id: "generated_1",
			userId: "user_123",
			name: "Evening Push",
		});
		expect(mocks.txInsertValues).toHaveBeenNthCalledWith(2, {
			id: "generated_2",
			routineId: "generated_1",
			userId: "user_123",
			description: "Evening Push",
		});
	});

	it("falls back to default names when session name and body fields are blank", async () => {
		mocks.findFirstSession.mockResolvedValueOnce({
			id: "session_1",
			userId: "user_123",
			name: "   ",
		});

		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/save-as-routine",
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ routineName: "  ", dayDescription: "" }),
				},
			),
			params: { id: "session_1" },
		});

		expect(response.status).toBe(201);
		expect(mocks.txInsertValues).toHaveBeenNthCalledWith(1, {
			id: "generated_1",
			userId: "user_123",
			name: "Custom Routine",
		});
		expect(mocks.txInsertValues).toHaveBeenNthCalledWith(2, {
			id: "generated_2",
			routineId: "generated_1",
			userId: "user_123",
			description: "Day 1",
		});
	});

	it("returns 500 when the transaction fails", async () => {
		mocks.transaction.mockRejectedValueOnce(new Error("tx failed"));

		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/save-as-routine",
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({}),
				},
			),
			params: { id: "session_1" },
		});

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to save session as routine",
		});
	});
});
