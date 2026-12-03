import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	requireAuth: vi.fn(),
	findFirstSession: vi.fn(),
	findFirstRoutineDay: vi.fn(),
	findManySetGroups: vi.fn(),
	transaction: vi.fn(),
	txDelete: vi.fn(),
	txDeleteWhere: vi.fn(),
	txInsert: vi.fn(),
	txInsertValues: vi.fn(),
	txUpdate: vi.fn(),
	txUpdateSet: vi.fn(),
	txUpdateWhere: vi.fn(),
	nanoid: vi.fn(),
	asc: vi.fn((value) => ({ type: "asc", value })),
	eq: vi.fn((left, right) => ({ type: "eq", left, right })),
	schema: {
		workoutSessions: {
			id: "workout_sessions.id",
		},
		routineDays: {
			id: "routine_days.id",
		},
		workoutSetGroups: {
			sessionId: "workout_set_groups.session_id",
			routineDayId: "workout_set_groups.routine_day_id",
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
			routineDays: {
				findFirst: mocks.findFirstRoutineDay,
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

import SyncTemplateRoute from "@/routes/api/sessions.$id.sync-template";

const handlers = SyncTemplateRoute.options.server?.handlers as {
	POST: (args: {
		request: Request;
		params: Record<string, string>;
	}) => Promise<Response>;
};

describe("POST /api/sessions/:id/sync-template", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_123" } });
		mocks.findFirstSession.mockResolvedValue({
			id: "session_1",
			userId: "user_123",
			templateId: "day_1",
		});
		mocks.findFirstRoutineDay.mockResolvedValue({
			id: "day_1",
			userId: "user_123",
		});
		mocks.findManySetGroups.mockResolvedValue([]);

		let idCounter = 0;
		mocks.nanoid.mockImplementation(() => {
			idCounter += 1;
			return `generated_${idCounter}`;
		});

		mocks.txDelete.mockReturnValue({ where: mocks.txDeleteWhere });
		mocks.txDeleteWhere.mockResolvedValue(undefined);
		mocks.txInsert.mockReturnValue({ values: mocks.txInsertValues });
		mocks.txInsertValues.mockResolvedValue(undefined);
		mocks.txUpdate.mockReturnValue({ set: mocks.txUpdateSet });
		mocks.txUpdateSet.mockReturnValue({ where: mocks.txUpdateWhere });
		mocks.txUpdateWhere.mockResolvedValue(undefined);

		mocks.transaction.mockImplementation(
			async (callback: (tx: unknown) => Promise<void>) =>
				callback({
					delete: mocks.txDelete,
					insert: mocks.txInsert,
					update: mocks.txUpdate,
				}),
		);
	});

	it("returns the auth response when authentication throws a Response", async () => {
		mocks.requireAuth.mockRejectedValueOnce(
			Response.json({ error: "Unauthorized" }, { status: 401 }),
		);

		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/sync-template",
				{
					method: "POST",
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
				"http://localhost/api/sessions/session_1/sync-template",
				{
					method: "POST",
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
				"http://localhost/api/sessions/missing/sync-template",
				{
					method: "POST",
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
			templateId: "day_1",
		});

		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/sync-template",
				{
					method: "POST",
				},
			),
			params: { id: "session_1" },
		});

		expect(response.status).toBe(403);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
	});

	it("returns 400 when session has no linked templateId", async () => {
		mocks.findFirstSession.mockResolvedValueOnce({
			id: "session_1",
			userId: "user_123",
			templateId: null,
		});

		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/sync-template",
				{
					method: "POST",
				},
			),
			params: { id: "session_1" },
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual({
			error: "Session is not linked to a routine template",
		});
	});

	it("returns 404 when routine template does not exist", async () => {
		mocks.findFirstRoutineDay.mockResolvedValueOnce(null);

		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/sync-template",
				{
					method: "POST",
				},
			),
			params: { id: "session_1" },
		});

		expect(response.status).toBe(404);
		await expect(response.json()).resolves.toEqual({
			error: "Routine template not found",
		});
	});

	it("returns 403 when routine template belongs to another user", async () => {
		mocks.findFirstRoutineDay.mockResolvedValueOnce({
			id: "day_1",
			userId: "other_user",
		});

		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/sync-template",
				{
					method: "POST",
				},
			),
			params: { id: "session_1" },
		});

		expect(response.status).toBe(403);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
	});

	it("replaces routine day set groups and sets with cloned session data in a transaction", async () => {
		mocks.findManySetGroups.mockResolvedValueOnce([
			{
				id: "sg_session_1",
				type: "SUPERSET",
				order: 2,
				comment: "Go heavy",
				sets: [
					{
						id: "set_session_1",
						exerciseId: "ex_1",
						type: "WARMUP",
						order: 1,
						reps: 10,
						repetitionUnitId: "rep_1",
						weight: 135,
						weightUnitId: "lb_1",
						restTime: 60,
						rpe: null,
						completed: true,
					},
					{
						id: "set_session_2",
						exerciseId: "ex_1",
						type: "NORMAL",
						order: 3,
						reps: 8,
						repetitionUnitId: "rep_1",
						weight: 185,
						weightUnitId: "lb_1",
						restTime: 120,
						rpe: 8.5,
						completed: true,
					},
				],
			},
		]);

		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/sync-template",
				{
					method: "POST",
				},
			),
			params: { id: "session_1" },
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({
			success: true,
			routineDayId: "day_1",
		});

		expect(mocks.transaction).toHaveBeenCalledTimes(1);
		expect(mocks.txDelete).toHaveBeenCalledWith(mocks.schema.workoutSetGroups);
		expect(mocks.txDeleteWhere).toHaveBeenCalledWith({
			type: "eq",
			left: mocks.schema.workoutSetGroups.routineDayId,
			right: "day_1",
		});

		expect(mocks.txInsertValues).toHaveBeenNthCalledWith(1, {
			id: "generated_1",
			userId: "user_123",
			routineDayId: "day_1",
			sessionId: null,
			type: "SUPERSET",
			order: 0,
			comment: "Go heavy",
		});
		expect(mocks.txInsertValues).toHaveBeenNthCalledWith(2, {
			id: "generated_2",
			userId: "user_123",
			setGroupId: "generated_1",
			exerciseId: "ex_1",
			type: "WARMUP",
			order: 0,
			reps: 10,
			repetitionUnitId: "rep_1",
			weight: 135,
			weightUnitId: "lb_1",
			restTime: 60,
			rpe: null,
			completed: false,
		});
		expect(mocks.txInsertValues).toHaveBeenNthCalledWith(3, {
			id: "generated_3",
			userId: "user_123",
			setGroupId: "generated_1",
			exerciseId: "ex_1",
			type: "NORMAL",
			order: 1,
			reps: 8,
			repetitionUnitId: "rep_1",
			weight: 185,
			weightUnitId: "lb_1",
			restTime: 120,
			rpe: 8.5,
			completed: false,
		});

		expect(mocks.txUpdate).toHaveBeenCalledWith(mocks.schema.routineDays);
		expect(mocks.txUpdateSet).toHaveBeenCalledWith({
			updatedAt: expect.any(Date),
		});
		expect(mocks.txUpdateWhere).toHaveBeenCalledWith({
			type: "eq",
			left: mocks.schema.routineDays.id,
			right: "day_1",
		});
	});

	it("returns a thrown Response from inside the handler", async () => {
		mocks.transaction.mockRejectedValueOnce(
			Response.json({ error: "Conflict" }, { status: 409 }),
		);

		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/sync-template",
				{
					method: "POST",
				},
			),
			params: { id: "session_1" },
		});

		expect(response.status).toBe(409);
		await expect(response.json()).resolves.toEqual({ error: "Conflict" });
	});

	it("returns 500 when the transaction fails", async () => {
		mocks.transaction.mockRejectedValueOnce(new Error("tx failed"));

		const response = await handlers.POST({
			request: new Request(
				"http://localhost/api/sessions/session_1/sync-template",
				{
					method: "POST",
				},
			),
			params: { id: "session_1" },
		});

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to sync routine template",
		});
	});
});
