import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	findFirstUserProfile: vi.fn(),
	findManyRepetitionUnits: vi.fn(),
	findManyWeightUnits: vi.fn(),
	eq: vi.fn((left, right) => ({ type: "eq", left, right })),
	schema: {
		userProfiles: {
			userId: "user_profiles.user_id",
		},
	},
}));

vi.mock("drizzle-orm", () => ({
	eq: mocks.eq,
}));

vi.mock("@/db", () => ({
	db: {
		query: {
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
	},
}));

vi.mock("@/db/schema", () => ({
	schema: mocks.schema,
}));

import { resolveSetUnitIds } from "@/lib/set-unit-defaults";

describe("resolveSetUnitIds", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.findFirstUserProfile.mockResolvedValue(null);
		mocks.findManyRepetitionUnits.mockResolvedValue([]);
		mocks.findManyWeightUnits.mockResolvedValue([]);
	});

	it("returns explicitly provided unit ids without querying the database", async () => {
		await expect(
			resolveSetUnitIds("user_123", {
				repetitionUnitId: "rep_explicit",
				weightUnitId: "weight_explicit",
			}),
		).resolves.toEqual({
			repetitionUnitId: "rep_explicit",
			weightUnitId: "weight_explicit",
		});

		expect(mocks.findFirstUserProfile).not.toHaveBeenCalled();
		expect(mocks.findManyRepetitionUnits).not.toHaveBeenCalled();
		expect(mocks.findManyWeightUnits).not.toHaveBeenCalled();
	});

	it("uses user profile default units when no overrides are given", async () => {
		mocks.findFirstUserProfile.mockResolvedValue({
			userId: "user_123",
			defaultRepetitionUnitId: "rep_profile",
			defaultWeightUnitId: "weight_profile",
		});

		await expect(resolveSetUnitIds("user_123")).resolves.toEqual({
			repetitionUnitId: "rep_profile",
			weightUnitId: "weight_profile",
		});

		expect(mocks.findFirstUserProfile).toHaveBeenCalledWith({
			where: {
				type: "eq",
				left: mocks.schema.userProfiles.userId,
				right: "user_123",
			},
		});
		expect(mocks.findManyRepetitionUnits).not.toHaveBeenCalled();
		expect(mocks.findManyWeightUnits).not.toHaveBeenCalled();
	});

	it("falls back to lookup tables for any unit missing from the profile", async () => {
		mocks.findFirstUserProfile.mockResolvedValue({
			userId: "user_123",
			defaultRepetitionUnitId: "rep_profile",
			defaultWeightUnitId: null,
		});
		mocks.findManyWeightUnits.mockResolvedValue([{ id: "weight_lookup" }]);

		await expect(resolveSetUnitIds("user_123")).resolves.toEqual({
			repetitionUnitId: "rep_profile",
			weightUnitId: "weight_lookup",
		});

		expect(mocks.findManyRepetitionUnits).not.toHaveBeenCalled();
		expect(mocks.findManyWeightUnits).toHaveBeenCalledWith({ limit: 1 });
	});

	it("resolves only the missing unit when one unit id is already provided", async () => {
		mocks.findFirstUserProfile.mockResolvedValue(null);
		mocks.findManyRepetitionUnits.mockResolvedValue([{ id: "rep_lookup" }]);

		await expect(
			resolveSetUnitIds("user_123", { weightUnitId: "weight_explicit" }),
		).resolves.toEqual({
			repetitionUnitId: "rep_lookup",
			weightUnitId: "weight_explicit",
		});

		expect(mocks.findManyRepetitionUnits).toHaveBeenCalledWith({ limit: 1 });
		expect(mocks.findManyWeightUnits).not.toHaveBeenCalled();
	});

	it("returns undefined when required units cannot be resolved", async () => {
		mocks.findFirstUserProfile.mockResolvedValue(null);
		mocks.findManyRepetitionUnits.mockResolvedValue([{ id: "rep_lookup" }]);
		mocks.findManyWeightUnits.mockResolvedValue([]);

		await expect(resolveSetUnitIds("user_123")).resolves.toBeUndefined();
	});
});
