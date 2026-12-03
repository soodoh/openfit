import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	requireAuth: vi.fn(),
	findFirstWorkoutSetGroup: vi.fn(),
	findFirstWorkoutSession: vi.fn(),
	findManyWorkoutSets: vi.fn(),
	findFirstWorkoutSet: vi.fn(),
	findFirstUserProfile: vi.fn(),
	findManyRepetitionUnits: vi.fn(),
	findManyWeightUnits: vi.fn(),
	insert: vi.fn(),
	insertValues: vi.fn(),
	nanoid: vi.fn(),
	eq: vi.fn((left, right) => ({ type: "eq", left, right })),
	schema: {
		userProfiles: {
			userId: "user_profiles.user_id",
		},
		workoutSessions: {
			id: "workout_sessions.id",
			endTime: "workout_sessions.end_time",
		},
		workoutSetGroups: {
			id: "workout_set_groups.id",
			userId: "workout_set_groups.user_id",
			sessionId: "workout_set_groups.session_id",
		},
		workoutSets: {
			id: "workout_sets.id",
			setGroupId: "workout_sets.set_group_id",
			order: "workout_sets.order",
		},
	},
}));

vi.mock("drizzle-orm", () => ({
	eq: mocks.eq,
}));

vi.mock("nanoid", () => ({
	nanoid: mocks.nanoid,
}));

vi.mock("@/db", () => ({
	db: {
		query: {
			workoutSessions: {
				findFirst: mocks.findFirstWorkoutSession,
			},
			workoutSetGroups: {
				findFirst: mocks.findFirstWorkoutSetGroup,
			},
			workoutSets: {
				findMany: mocks.findManyWorkoutSets,
				findFirst: mocks.findFirstWorkoutSet,
			},
			userProfiles: {
				findFirst: mocks.findFirstUserProfile,
			},
			repetitionUnits: {
				findMany: mocks.findManyRepetitionUnits,
			},
			weightUnits: {
				findMany: mocks.findManyWeightUnits,
			},
		},
		insert: mocks.insert,
	},
}));

vi.mock("@/db/schema", () => ({
	schema: mocks.schema,
}));

vi.mock("@/lib/auth-middleware", () => ({
	requireAuth: mocks.requireAuth,
}));

import SetsRoute from "@/routes/api/sets";

const handlers = SetsRoute.options.server?.handlers as {
	POST: (args: { request: Request }) => Promise<Response>;
};

describe("POST /api/sets", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_123" } });
		mocks.findFirstUserProfile.mockResolvedValue(null);
		mocks.insert.mockReturnValue({ values: mocks.insertValues });
		mocks.insertValues.mockResolvedValue(undefined);
		mocks.nanoid.mockReturnValue("set_new");
	});

	it("returns the auth response when authorization fails", async () => {
		const authResponse = Response.json({ error: "Nope" }, { status: 401 });
		mocks.requireAuth.mockRejectedValue(authResponse);

		const response = await handlers.POST({
			request: new Request("http://localhost/api/sets", {
				method: "POST",
				body: JSON.stringify({
					setGroupId: "group_123",
					exerciseId: "exercise_1",
				}),
				headers: { "Content-Type": "application/json" },
			}),
		});

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Nope" });
	});

	it("falls back to a generic 401 when auth throws unexpectedly", async () => {
		mocks.requireAuth.mockRejectedValue(new Error("auth failed"));

		const response = await handlers.POST({
			request: new Request("http://localhost/api/sets", {
				method: "POST",
				body: JSON.stringify({
					setGroupId: "group_123",
					exerciseId: "exercise_1",
				}),
				headers: { "Content-Type": "application/json" },
			}),
		});

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
	});

	it("returns 400 for an invalid create payload", async () => {
		const response = await handlers.POST({
			request: new Request("http://localhost/api/sets", {
				method: "POST",
				body: JSON.stringify({}),
				headers: { "Content-Type": "application/json" },
			}),
		});

		expect(response.status).toBe(400);
		await expect(response.json()).resolves.toEqual(
			expect.objectContaining({
				error: "Invalid request body",
				issues: expect.arrayContaining([
					expect.objectContaining({ path: ["setGroupId"] }),
					expect.objectContaining({ path: ["exerciseId"] }),
				]),
			}),
		);
		expect(mocks.findFirstWorkoutSetGroup).not.toHaveBeenCalled();
	});

	it("returns 403 when the set group belongs to another user", async () => {
		mocks.findFirstWorkoutSetGroup.mockResolvedValue({
			id: "group_123",
			userId: "user_other",
		});

		const response = await handlers.POST({
			request: new Request("http://localhost/api/sets", {
				method: "POST",
				body: JSON.stringify({
					setGroupId: "group_123",
					exerciseId: "exercise_1",
				}),
				headers: { "Content-Type": "application/json" },
			}),
		});

		expect(response.status).toBe(403);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
		expect(mocks.insert).not.toHaveBeenCalled();
	});

	it("creates a set with default units, ordering, and auto-completion", async () => {
		mocks.findFirstWorkoutSetGroup.mockResolvedValue({
			id: "group_123",
			userId: "user_123",
			sessionId: "session_123",
		});
		mocks.findFirstWorkoutSession.mockResolvedValue({
			id: "session_123",
			endTime: new Date("2025-01-01T01:00:00.000Z"),
		});
		mocks.findManyWorkoutSets.mockResolvedValue([
			{ id: "set_1", order: 0 },
			{ id: "set_2", order: 1 },
		]);
		mocks.findManyRepetitionUnits.mockResolvedValue([{ id: "rep_unit" }]);
		mocks.findManyWeightUnits.mockResolvedValue([{ id: "weight_unit" }]);
		mocks.findFirstWorkoutSet.mockResolvedValue({
			id: "set_new",
			setGroupId: "group_123",
			completed: true,
			order: 2,
			exercise: { id: "exercise_1" },
			repetitionUnit: { id: "rep_unit" },
			weightUnit: { id: "weight_unit" },
		});

		const response = await handlers.POST({
			request: new Request("http://localhost/api/sets", {
				method: "POST",
				body: JSON.stringify({
					setGroupId: "group_123",
					exerciseId: "exercise_1",
				}),
				headers: { "Content-Type": "application/json" },
			}),
		});

		expect(response.status).toBe(201);
		await expect(response.json()).resolves.toEqual(
			expect.objectContaining({
				id: "set_new",
				setGroupId: "group_123",
				order: 2,
				completed: true,
			}),
		);
		expect(mocks.insertValues).toHaveBeenCalledWith(
			expect.objectContaining({
				id: "set_new",
				setGroupId: "group_123",
				exerciseId: "exercise_1",
				order: 2,
				reps: 10,
				repetitionUnitId: "rep_unit",
				weight: 0,
				weightUnitId: "weight_unit",
				restTime: 0,
				completed: true,
			}),
		);
	});

	it("creates a set with every optional field when they are provided", async () => {
		mocks.findFirstWorkoutSetGroup.mockResolvedValue({
			id: "group_123",
			userId: "user_123",
			sessionId: "session_123",
		});
		mocks.findFirstWorkoutSession.mockResolvedValue({
			id: "session_123",
		});
		mocks.findManyWorkoutSets.mockResolvedValue([{ id: "set_1", order: 0 }]);
		mocks.findManyRepetitionUnits.mockResolvedValue([{ id: "rep_unit" }]);
		mocks.findManyWeightUnits.mockResolvedValue([{ id: "weight_unit" }]);
		mocks.findFirstWorkoutSet.mockResolvedValue({
			id: "set_new",
			setGroupId: "group_123",
			type: "WARMUP",
			reps: 15,
			repetitionUnitId: "rep_unit",
			weight: 225,
			weightUnitId: "weight_unit",
			restTime: 120,
			rpe: 8.5,
			completed: false,
			exercise: { id: "exercise_1" },
			repetitionUnit: { id: "rep_unit" },
			weightUnit: { id: "weight_unit" },
		});

		const response = await handlers.POST({
			request: new Request("http://localhost/api/sets", {
				method: "POST",
				body: JSON.stringify({
					setGroupId: "group_123",
					exerciseId: "exercise_1",
					type: "WARMUP",
					reps: 15,
					repetitionUnitId: "rep_unit",
					weight: 225,
					weightUnitId: "weight_unit",
					restTime: 120,
					rpe: 8.5,
				}),
				headers: { "Content-Type": "application/json" },
			}),
		});

		expect(response.status).toBe(201);
		await expect(response.json()).resolves.toEqual(
			expect.objectContaining({
				id: "set_new",
				setGroupId: "group_123",
				type: "WARMUP",
				reps: 15,
				repetitionUnitId: "rep_unit",
				weight: 225,
				weightUnitId: "weight_unit",
				restTime: 120,
				rpe: 8.5,
				completed: false,
			}),
		);
		expect(mocks.insertValues).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "WARMUP",
				reps: 15,
				repetitionUnitId: "rep_unit",
				weight: 225,
				weightUnitId: "weight_unit",
				restTime: 120,
				rpe: 8.5,
				completed: false,
			}),
		);
	});

	it("defaults omitted fields from the highest-order existing set in the group", async () => {
		mocks.findFirstWorkoutSetGroup.mockResolvedValue({
			id: "group_123",
			userId: "user_123",
			sessionId: "session_123",
		});
		mocks.findFirstWorkoutSession.mockResolvedValue({
			id: "session_123",
			endTime: null,
		});
		mocks.findManyWorkoutSets.mockResolvedValue([
			{
				id: "set_2",
				exerciseId: "exercise_1",
				order: 2,
				type: "DROPSET",
				reps: 12,
				weight: 62.5,
				repetitionUnitId: "rep_prev",
				weightUnitId: "weight_prev",
				restTime: 90,
				rpe: 8,
			},
			{
				id: "set_1",
				exerciseId: "exercise_1",
				order: 0,
				type: "WARMUP",
				reps: 8,
				weight: 40,
				repetitionUnitId: "rep_old",
				weightUnitId: "weight_old",
				restTime: 45,
				rpe: 6,
			},
		]);
		mocks.findFirstWorkoutSet.mockResolvedValue({
			id: "set_new",
			setGroupId: "group_123",
			order: 3,
			type: "DROPSET",
			reps: 12,
			weight: 62.5,
			repetitionUnitId: "rep_prev",
			weightUnitId: "weight_prev",
			restTime: 90,
			rpe: 8,
			completed: false,
		});

		const response = await handlers.POST({
			request: new Request("http://localhost/api/sets", {
				method: "POST",
				body: JSON.stringify({
					setGroupId: "group_123",
					exerciseId: "exercise_1",
				}),
				headers: { "Content-Type": "application/json" },
			}),
		});

		expect(response.status).toBe(201);
		expect(mocks.insertValues).toHaveBeenCalledWith(
			expect.objectContaining({
				id: "set_new",
				setGroupId: "group_123",
				exerciseId: "exercise_1",
				order: 3,
				type: "DROPSET",
				reps: 12,
				weight: 62.5,
				repetitionUnitId: "rep_prev",
				weightUnitId: "weight_prev",
				restTime: 90,
				rpe: 8,
				completed: false,
			}),
		);
		expect(mocks.findFirstUserProfile).not.toHaveBeenCalled();
	});

	it("lets explicitly passed fields override values from the previous set", async () => {
		mocks.findFirstWorkoutSetGroup.mockResolvedValue({
			id: "group_123",
			userId: "user_123",
			sessionId: null,
		});
		mocks.findManyWorkoutSets.mockResolvedValue([
			{
				id: "set_1",
				exerciseId: "exercise_1",
				order: 0,
				type: "DROPSET",
				reps: 12,
				weight: 62.5,
				repetitionUnitId: "rep_prev",
				weightUnitId: "weight_prev",
				restTime: 90,
				rpe: 8.5,
			},
		]);
		mocks.findFirstWorkoutSet.mockResolvedValue({
			id: "set_new",
			setGroupId: "group_123",
			order: 1,
		});

		const response = await handlers.POST({
			request: new Request("http://localhost/api/sets", {
				method: "POST",
				body: JSON.stringify({
					setGroupId: "group_123",
					exerciseId: "exercise_1",
					reps: 6,
					weight: 12.5,
					type: "NORMAL",
					rpe: null,
				}),
				headers: { "Content-Type": "application/json" },
			}),
		});

		expect(response.status).toBe(201);
		expect(mocks.insertValues).toHaveBeenCalledWith(
			expect.objectContaining({
				order: 1,
				type: "NORMAL",
				reps: 6,
				weight: 12.5,
				repetitionUnitId: "rep_prev",
				weightUnitId: "weight_prev",
				restTime: 90,
				rpe: null,
				completed: false,
			}),
		);
	});

	it("uses user profile default units when no existing sets exist in the group", async () => {
		mocks.findFirstWorkoutSetGroup.mockResolvedValue({
			id: "group_123",
			userId: "user_123",
			sessionId: null,
		});
		mocks.findManyWorkoutSets.mockResolvedValue([]);
		mocks.findFirstUserProfile.mockResolvedValue({
			userId: "user_123",
			defaultRepetitionUnitId: "rep_profile",
			defaultWeightUnitId: "weight_profile",
		});
		mocks.findFirstWorkoutSet.mockResolvedValue({
			id: "set_new",
			setGroupId: "group_123",
			order: 0,
		});

		const response = await handlers.POST({
			request: new Request("http://localhost/api/sets", {
				method: "POST",
				body: JSON.stringify({
					setGroupId: "group_123",
					exerciseId: "exercise_1",
				}),
				headers: { "Content-Type": "application/json" },
			}),
		});

		expect(response.status).toBe(201);
		expect(mocks.insertValues).toHaveBeenCalledWith(
			expect.objectContaining({
				order: 0,
				type: "NORMAL",
				reps: 10,
				weight: 0,
				restTime: 0,
				repetitionUnitId: "rep_profile",
				weightUnitId: "weight_profile",
			}),
		);
		expect(mocks.findManyRepetitionUnits).not.toHaveBeenCalled();
		expect(mocks.findManyWeightUnits).not.toHaveBeenCalled();
	});

	it("inherits from the highest-order set with the same exerciseId in a superset", async () => {
		mocks.findFirstWorkoutSetGroup.mockResolvedValue({
			id: "group_superset",
			userId: "user_123",
			sessionId: null,
			type: "SUPERSET",
		});
		mocks.findManyWorkoutSets.mockResolvedValue([
			{
				id: "set_1",
				exerciseId: "bench",
				order: 0,
				type: "NORMAL",
				reps: 5,
				weight: 225,
				repetitionUnitId: "rep_bench",
				weightUnitId: "weight_bench",
				restTime: 180,
			},
			{
				id: "set_2",
				exerciseId: "row",
				order: 1,
				type: "NORMAL",
				reps: 12,
				weight: 70,
				repetitionUnitId: "rep_row_old",
				weightUnitId: "weight_row_old",
				restTime: 60,
			},
			{
				id: "set_3",
				exerciseId: "row",
				order: 2,
				type: "DROPSET",
				reps: 10,
				weight: 75,
				repetitionUnitId: "rep_row",
				weightUnitId: "weight_row",
				restTime: 75,
			},
			{
				id: "set_4",
				exerciseId: "bench",
				order: 3,
				type: "FAILURE",
				reps: 3,
				weight: 235,
				repetitionUnitId: "rep_bench",
				weightUnitId: "weight_bench",
				restTime: 240,
			},
		]);
		mocks.findFirstWorkoutSet.mockResolvedValue({
			id: "set_new",
			setGroupId: "group_superset",
			exerciseId: "row",
			order: 4,
		});

		const response = await handlers.POST({
			request: new Request("http://localhost/api/sets", {
				method: "POST",
				body: JSON.stringify({
					setGroupId: "group_superset",
					exerciseId: "row",
				}),
				headers: { "Content-Type": "application/json" },
			}),
		});

		expect(response.status).toBe(201);
		expect(mocks.insertValues).toHaveBeenCalledWith(
			expect.objectContaining({
				id: "set_new",
				setGroupId: "group_superset",
				exerciseId: "row",
				order: 4,
				type: "DROPSET",
				reps: 10,
				weight: 75,
				repetitionUnitId: "rep_row",
				weightUnitId: "weight_row",
				restTime: 75,
				completed: false,
			}),
		);
		expect(mocks.findFirstUserProfile).not.toHaveBeenCalled();
	});

	it("falls back to profile defaults when adding a newly paired exercise to a superset", async () => {
		mocks.findFirstWorkoutSetGroup.mockResolvedValue({
			id: "group_superset",
			userId: "user_123",
			sessionId: null,
			type: "SUPERSET",
		});
		mocks.findManyWorkoutSets.mockResolvedValue([
			{
				id: "set_1",
				exerciseId: "bench",
				order: 0,
				type: "FAILURE",
				reps: 5,
				weight: 225,
				repetitionUnitId: "rep_bench",
				weightUnitId: "weight_bench",
				restTime: 180,
			},
			{
				id: "set_2",
				exerciseId: "bench",
				order: 1,
				type: "FAILURE",
				reps: 5,
				weight: 225,
				repetitionUnitId: "rep_bench",
				weightUnitId: "weight_bench",
				restTime: 180,
			},
		]);
		mocks.findFirstUserProfile.mockResolvedValue({
			userId: "user_123",
			defaultRepetitionUnitId: "rep_profile",
			defaultWeightUnitId: "weight_profile",
		});
		mocks.findFirstWorkoutSet.mockResolvedValue({
			id: "set_new",
			setGroupId: "group_superset",
			exerciseId: "curl",
			order: 2,
		});

		const response = await handlers.POST({
			request: new Request("http://localhost/api/sets", {
				method: "POST",
				body: JSON.stringify({
					setGroupId: "group_superset",
					exerciseId: "curl",
				}),
				headers: { "Content-Type": "application/json" },
			}),
		});

		expect(response.status).toBe(201);
		expect(mocks.insertValues).toHaveBeenCalledWith(
			expect.objectContaining({
				id: "set_new",
				setGroupId: "group_superset",
				exerciseId: "curl",
				order: 2,
				type: "NORMAL",
				reps: 10,
				weight: 0,
				restTime: 0,
				repetitionUnitId: "rep_profile",
				weightUnitId: "weight_profile",
				completed: false,
			}),
		);
	});

	it("returns 500 when default units are missing", async () => {
		mocks.findFirstWorkoutSetGroup.mockResolvedValue({
			id: "group_123",
			userId: "user_123",
			sessionId: null,
		});
		mocks.findManyWorkoutSets.mockResolvedValue([]);
		mocks.findManyRepetitionUnits.mockResolvedValue([]);
		mocks.findManyWeightUnits.mockResolvedValue([]);

		const response = await handlers.POST({
			request: new Request("http://localhost/api/sets", {
				method: "POST",
				body: JSON.stringify({
					setGroupId: "group_123",
					exerciseId: "exercise_1",
				}),
				headers: { "Content-Type": "application/json" },
			}),
		});

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Units not found - please seed the database first",
		});
		expect(mocks.insert).not.toHaveBeenCalled();
	});

	it("returns 500 for unexpected database failures", async () => {
		mocks.findFirstWorkoutSetGroup.mockResolvedValue({
			id: "group_123",
			userId: "user_123",
		});
		mocks.findManyWorkoutSets.mockResolvedValue([]);
		mocks.findManyRepetitionUnits.mockResolvedValue([{ id: "rep_unit" }]);
		mocks.findManyWeightUnits.mockResolvedValue([{ id: "weight_unit" }]);
		mocks.insertValues.mockRejectedValue(new Error("boom"));

		const response = await handlers.POST({
			request: new Request("http://localhost/api/sets", {
				method: "POST",
				body: JSON.stringify({
					setGroupId: "group_123",
					exerciseId: "exercise_1",
				}),
				headers: { "Content-Type": "application/json" },
			}),
		});

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to create set",
		});
	});
});
