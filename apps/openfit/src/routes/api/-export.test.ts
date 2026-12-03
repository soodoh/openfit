import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	requireAuth: vi.fn(),
	findManySessions: vi.fn(),
	withSessionsData: vi.fn(),
	findFirstProfile: vi.fn(),
	findManyGyms: vi.fn(),
	findManyExercises: vi.fn(),
	findManyRoutines: vi.fn(),
	asc: vi.fn((col) => ({ type: "asc", col })),
	desc: vi.fn((col) => ({ type: "desc", col })),
	eq: vi.fn((left, right) => ({ type: "eq", left, right })),
	schema: {
		workoutSessions: { userId: "ws.user_id", startTime: "ws.start_time" },
		userProfiles: { userId: "up.user_id" },
		gyms: { userId: "gyms.user_id", name: "gyms.name" },
		exercises: {
			createdByUserId: "ex.created_by_user_id",
			name: "ex.name",
		},
		exerciseInstructions: { order: "ei.order" },
		routines: { userId: "r.user_id", name: "r.name" },
		routineDays: { createdAt: "rd.created_at" },
		workoutSetGroups: { order: "wsg.order" },
		workoutSets: { order: "wset.order" },
	},
}));

vi.mock("drizzle-orm", () => ({
	asc: mocks.asc,
	desc: mocks.desc,
	eq: mocks.eq,
}));

vi.mock("@/db", () => ({
	db: {
		query: {
			workoutSessions: { findMany: mocks.findManySessions },
			userProfiles: { findFirst: mocks.findFirstProfile },
			gyms: { findMany: mocks.findManyGyms },
			exercises: { findMany: mocks.findManyExercises },
			routines: { findMany: mocks.findManyRoutines },
		},
	},
}));

vi.mock("@/db/schema", () => ({
	schema: mocks.schema,
}));

vi.mock("@/lib/auth-middleware", () => ({
	requireAuth: mocks.requireAuth,
}));

vi.mock("@/lib/data-loaders", () => ({
	withSessionsData: mocks.withSessionsData,
}));

import ExportRoute from "@/routes/api/export";

const handlers = ExportRoute.options.server?.handlers as {
	GET: (args: { request: Request }) => Promise<Response>;
};

describe("GET /api/export", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_1" } });
		mocks.findManySessions.mockResolvedValue([{ id: "sess_1" }]);
		mocks.withSessionsData.mockResolvedValue([
			{
				id: "sess_1",
				name: "Upper Body",
				notes: "Good pump",
				impression: 5,
				startTime: new Date("2026-04-01T10:00:00.000Z"),
				endTime: new Date("2026-04-01T10:45:00.000Z"),
				setGroups: [
					{
						id: "sg_1",
						type: "NORMAL",
						order: 0,
						comment: "Heavy",
						sets: [
							{
								id: "set_1",
								order: 0,
								type: "NORMAL",
								reps: 8,
								weight: 185,
								restTime: 90,
								rpe: 8.5,
								completed: true,
								exercise: { id: "ex_1", name: "Bench Press" },
								weightUnit: { id: "wu_lb", name: "lb" },
								repetitionUnit: { id: "ru_rep", name: "Repetitions" },
							},
						],
					},
				],
			},
		]);
		mocks.findFirstProfile.mockResolvedValue({
			theme: "dark",
			defaultWeightUnit: { name: "lb" },
			defaultRepetitionUnit: { name: "Repetitions" },
		});
		mocks.findManyGyms.mockResolvedValue([
			{
				name: "Home Gym",
				equipment: [{ equipment: { name: "Barbell" } }],
			},
		]);
		mocks.findManyExercises.mockResolvedValue([
			{
				name: "Landmine Press",
				category: { name: "Strength" },
				level: "intermediate",
				equipment: { name: "Barbell" },
				force: "push",
				mechanic: "compound",
				primaryMuscles: [{ muscleGroup: { name: "Shoulders" } }],
				secondaryMuscles: [{ muscleGroup: { name: "Triceps" } }],
				instructions: [{ instruction: "Press up" }],
			},
		]);
		mocks.findManyRoutines.mockResolvedValue([
			{
				name: "PPL",
				description: "Push Pull Legs",
				days: [
					{
						description: "Push Day",
						weekdays: [{ weekday: 1 }],
						setGroups: [
							{
								type: "NORMAL",
								comment: null,
								sets: [
									{
										exercise: { name: "Bench Press" },
										type: "NORMAL",
										reps: 10,
										repetitionUnit: { name: "Repetitions" },
										weight: 135,
										weightUnit: { name: "lb" },
										restTime: 90,
										rpe: 7,
										completed: false,
									},
								],
							},
						],
					},
				],
			},
		]);
	});

	it("returns 401 when unauthenticated", async () => {
		mocks.requireAuth.mockRejectedValueOnce(
			Response.json({ error: "Unauthorized" }, { status: 401 }),
		);

		const response = await handlers.GET({
			request: new Request("http://localhost/api/export"),
		});

		expect(response.status).toBe(401);
	});

	it("returns 400 for an unsupported export format", async () => {
		const response = await handlers.GET({
			request: new Request("http://localhost/api/export?format=xml"),
		});

		expect(response.status).toBe(400);
	});

	it("exports full versioned JSON backup by default with attachment headers", async () => {
		const response = await handlers.GET({
			request: new Request("http://localhost/api/export"),
		});

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toContain("application/json");
		expect(response.headers.get("Content-Disposition")).toMatch(
			/^attachment; filename="openfit-export-\d{4}-\d{2}-\d{2}\.json"$/,
		);

		const body = await response.json();
		expect(body).toMatchObject({
			version: 1,
			profile: {
				theme: "dark",
				defaultWeightUnit: "lb",
				defaultRepetitionUnit: "Repetitions",
			},
			gyms: [{ name: "Home Gym", equipment: ["Barbell"] }],
			customExercises: [
				{
					name: "Landmine Press",
					category: "Strength",
					level: "intermediate",
					equipment: "Barbell",
					force: "push",
					mechanic: "compound",
					primaryMuscles: ["Shoulders"],
					secondaryMuscles: ["Triceps"],
					instructions: ["Press up"],
				},
			],
			routines: [
				{
					name: "PPL",
					description: "Push Pull Legs",
				},
			],
			sessions: [
				{
					name: "Upper Body",
					notes: "Good pump",
					impression: 5,
				},
			],
		});
	});

	it("exports workout sessions as CSV with text/csv content-type", async () => {
		const response = await handlers.GET({
			request: new Request("http://localhost/api/export?format=csv"),
		});

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe(
			"text/csv; charset=utf-8",
		);
		expect(response.headers.get("Content-Disposition")).toMatch(
			/^attachment; filename="openfit-export-\d{4}-\d{2}-\d{2}\.csv"$/,
		);

		const text = await response.text();
		expect(text).toContain(
			"Date,Workout Name,Duration (min),Exercise,Set Order,Set Type,Weight,Weight Unit,Reps,Rep Unit,RPE,Rest (s),Notes",
		);
		expect(text).toContain(
			"2026-04-01T10:00:00.000Z,Upper Body,45,Bench Press,1,NORMAL,185,lb,8,Repetitions,8.5,90,Good pump",
		);
	});

	it("returns 500 when an unexpected database error occurs", async () => {
		mocks.findManySessions.mockRejectedValueOnce(new Error("db error"));

		const response = await handlers.GET({
			request: new Request("http://localhost/api/export?format=json"),
		});

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to export data",
		});
	});
});
