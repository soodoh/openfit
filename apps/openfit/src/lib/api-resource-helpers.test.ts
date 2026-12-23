import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	findFirstGym: vi.fn(),
}));

vi.mock("@/db", () => ({
	db: {
		query: {
			gyms: {
				findFirst: mocks.findFirstGym,
			},
		},
	},
}));

import { loadGymWithEquipment, requireOwnedGym } from "./api-resource-helpers";

describe("api-resource-helpers", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("load helpers", () => {
		it("loads a gym with equipment relation", async () => {
			mocks.findFirstGym.mockResolvedValue({ id: "gym_1" });

			await expect(loadGymWithEquipment("gym_1")).resolves.toEqual({
				id: "gym_1",
			});
			expect(mocks.findFirstGym).toHaveBeenCalledWith(
				expect.objectContaining({
					where: expect.anything(),
					with: {
						equipment: true,
					},
				}),
			);
		});
	});

	describe("requireOwnedGym", () => {
		it("returns not found when the gym does not exist", async () => {
			mocks.findFirstGym.mockResolvedValue(null);

			await expect(requireOwnedGym("user_1", "gym_1")).resolves.toEqual({
				status: 404,
				error: "Gym not found",
			});
		});

		it("returns unauthorized when gym owner does not match", async () => {
			mocks.findFirstGym.mockResolvedValue({
				id: "gym_1",
				userId: "user_2",
			});

			await expect(requireOwnedGym("user_1", "gym_1")).resolves.toEqual({
				status: 403,
				error: "Unauthorized",
			});
		});

		it("returns the gym when owner matches", async () => {
			const gym = {
				id: "gym_1",
				userId: "user_1",
			};
			mocks.findFirstGym.mockResolvedValue(gym);

			await expect(requireOwnedGym("user_1", "gym_1")).resolves.toEqual({
				status: 200,
				gym,
			});
		});
	});
});
