import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	requireAuth: vi.fn(),
	findFirstWorkoutSetGroup: vi.fn(),
	findFirstWorkoutSet: vi.fn(),
	update: vi.fn(),
	updateSet: vi.fn(),
	updateWhere: vi.fn(),
	delete: vi.fn(),
	deleteWhere: vi.fn(),
	eq: vi.fn((left, right) => ({ type: "eq", left, right })),
	schema: {
		workoutSetGroups: {
			id: "workout_set_groups.id",
			userId: "workout_set_groups.user_id",
		},
		workoutSets: {
			id: "workout_sets.id",
			userId: "workout_sets.user_id",
			setGroupId: "workout_sets.set_group_id",
			order: "workout_sets.order",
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
			workoutSets: {
				findFirst: mocks.findFirstWorkoutSet,
			},
		},
		update: mocks.update,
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
import SetDetailRoute from "@/routes/api/sets.$id";

const setGroupDetailHandlers = SetGroupDetailRoute.options.server?.handlers as {
	PATCH: (args: {
		request: Request;
		params: Record<string, string>;
	}) => Promise<Response>;
	DELETE: (args: {
		request: Request;
		params: Record<string, string>;
	}) => Promise<Response>;
};

const setDetailHandlers = SetDetailRoute.options.server?.handlers as {
	DELETE: (args: {
		request: Request;
		params: Record<string, string>;
	}) => Promise<Response>;
};

describe("PATCH /api/set-groups/:id", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_123" } });
		mocks.update.mockReturnValue({
			set: mocks.updateSet,
		});
		mocks.updateSet.mockReturnValue({
			where: mocks.updateWhere,
		});
		mocks.updateWhere.mockResolvedValue(undefined);
	});

	it("returns 404 when the set group does not exist", async () => {
		mocks.findFirstWorkoutSetGroup.mockResolvedValue(null);

		const response = await setGroupDetailHandlers.PATCH({
			request: new Request("http://localhost/api/set-groups/group_missing", {
				method: "PATCH",
				body: JSON.stringify({ type: "SUPERSET" }),
				headers: { "Content-Type": "application/json" },
			}),
			params: { id: "group_missing" },
		});

		expect(response.status).toBe(404);
		await expect(response.json()).resolves.toEqual({
			error: "Set group not found",
		});
		expect(mocks.update).not.toHaveBeenCalled();
	});
});

describe("DELETE /api/set-groups/:id", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_123" } });
	});

	it("returns 403 when deleting another user's set group", async () => {
		mocks.findFirstWorkoutSetGroup.mockResolvedValue({
			id: "group_456",
			userId: "user_999",
		});

		const response = await setGroupDetailHandlers.DELETE({
			request: new Request("http://localhost/api/set-groups/group_456", {
				method: "DELETE",
			}),
			params: { id: "group_456" },
		});

		expect(response.status).toBe(403);
		await expect(response.json()).resolves.toEqual({ error: "Unauthorized" });
		expect(mocks.delete).not.toHaveBeenCalled();
	});
});

describe("DELETE /api/sets/:id", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.requireAuth.mockResolvedValue({ user: { id: "user_123" } });
		mocks.delete.mockReturnValue({
			where: mocks.deleteWhere,
		});
		mocks.deleteWhere.mockResolvedValue(undefined);
	});

	it("deletes the set group when removing the last set", async () => {
		mocks.findFirstWorkoutSet
			.mockResolvedValueOnce({
				id: "set_123",
				userId: "user_123",
				setGroupId: "group_123",
			})
			.mockResolvedValueOnce(null);

		const response = await setDetailHandlers.DELETE({
			request: new Request("http://localhost/api/sets/set_123", {
				method: "DELETE",
			}),
			params: { id: "set_123" },
		});

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({
			success: true,
			setGroupDeleted: true,
		});
		expect(mocks.deleteWhere).toHaveBeenNthCalledWith(1, {
			type: "eq",
			left: mocks.schema.workoutSets.id,
			right: "set_123",
		});
		expect(mocks.deleteWhere).toHaveBeenNthCalledWith(2, {
			type: "eq",
			left: mocks.schema.workoutSetGroups.id,
			right: "group_123",
		});
	});
});
