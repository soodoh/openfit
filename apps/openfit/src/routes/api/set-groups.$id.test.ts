import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	requireAuth: vi.fn(),
	findFirstWorkoutSetGroup: vi.fn(),
	delete: vi.fn(),
	deleteWhere: vi.fn(),
	eq: vi.fn((left, right) => ({ type: "eq", left, right })),
	schema: {
		workoutSetGroups: {
			id: "workout_set_groups.id",
			userId: "workout_set_groups.user_id",
		},
	},
}));

vi.mock("drizzle-orm", () => ({
	eq: mocks.eq,
}));

vi.mock("@/db", () => ({
	db: {
		query: {
			workoutSetGroups: {
				findFirst: mocks.findFirstWorkoutSetGroup,
			},
		},
		delete: mocks.delete,
	},
}));

vi.mock("@/db/schema", () => ({
	schema: mocks.schema,
}));

vi.mock("@/lib/auth-middleware", () => ({
	requireAuth: mocks.requireAuth,
}));

import SetGroupDetailRoute from "@/routes/api/set-groups.$id";

const handlers = SetGroupDetailRoute.options.server?.handlers as {
	DELETE: (args: {
		request: Request;
		params: Record<string, string>;
	}) => Promise<Response>;
};

describe("DELETE /api/set-groups/:id", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.delete.mockReturnValue({ where: mocks.deleteWhere });
		mocks.deleteWhere.mockResolvedValue(undefined);
	});

	it("returns the auth response when authorization fails", async () => {
		const authResponse = Response.json({ error: "Nope" }, { status: 401 });
		mocks.requireAuth.mockRejectedValue(authResponse);

		const response = await handlers.DELETE({
			request: new Request("http://localhost/api/set-groups/group_123", {
				method: "DELETE",
			}),
			params: { id: "group_123" },
		});

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Nope" });
		expect(mocks.delete).not.toHaveBeenCalled();
	});

	it("falls back to a generic 401 when auth throws unexpectedly", async () => {
		mocks.requireAuth.mockRejectedValue(new Error("auth failed"));

		const response = await handlers.DELETE({
			request: new Request("http://localhost/api/set-groups/group_123", {
				method: "DELETE",
			}),
			params: { id: "group_123" },
		});

		expect(response.status).toBe(401);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
	});

	it("returns 404 when the set group does not exist", async () => {
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_123" } });
		mocks.findFirstWorkoutSetGroup.mockResolvedValue(null);

		const response = await handlers.DELETE({
			request: new Request("http://localhost/api/set-groups/group_missing", {
				method: "DELETE",
			}),
			params: { id: "group_missing" },
		});

		expect(response.status).toBe(404);
		await expect(response.json()).resolves.toEqual({
			error: "Set group not found",
		});
		expect(mocks.delete).not.toHaveBeenCalled();
	});

	it("returns 403 when deleting another user's set group", async () => {
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_123" } });
		mocks.findFirstWorkoutSetGroup.mockResolvedValue({
			id: "group_123",
			userId: "user_other",
		});

		const response = await handlers.DELETE({
			request: new Request("http://localhost/api/set-groups/group_123", {
				method: "DELETE",
			}),
			params: { id: "group_123" },
		});

		expect(response.status).toBe(403);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
		expect(mocks.delete).not.toHaveBeenCalled();
	});

	it("deletes the set group when the owner requests it", async () => {
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_123" } });
		mocks.findFirstWorkoutSetGroup.mockResolvedValue({
			id: "group_123",
			userId: "user_123",
		});

		const response = await handlers.DELETE({
			request: new Request("http://localhost/api/set-groups/group_123", {
				method: "DELETE",
			}),
			params: { id: "group_123" },
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true });
		expect(mocks.deleteWhere).toHaveBeenCalledWith({
			type: "eq",
			left: mocks.schema.workoutSetGroups.id,
			right: "group_123",
		});
	});

	it("returns 500 for unexpected delete failures", async () => {
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_123" } });
		mocks.findFirstWorkoutSetGroup.mockResolvedValue({
			id: "group_123",
			userId: "user_123",
		});
		mocks.deleteWhere.mockRejectedValue(new Error("boom"));

		const response = await handlers.DELETE({
			request: new Request("http://localhost/api/set-groups/group_123", {
				method: "DELETE",
			}),
			params: { id: "group_123" },
		});

		expect(response.status).toBe(500);
		await expect(response.json()).resolves.toEqual({
			error: "Failed to delete set group",
		});
	});
});
