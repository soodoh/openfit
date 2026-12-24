import { describe, expect, it } from "vitest";
import { serializeGym } from "@/lib/api-serializers";

describe("api serializers", () => {
	it("serializeGym converts equipment relations to equipmentIds", () => {
		const gym = serializeGym({
			id: "gym_123",
			userId: "user_123",
			name: "Home Gym",
			createdAt: new Date("2026-04-01T00:00:00.000Z"),
			updatedAt: new Date("2026-04-02T00:00:00.000Z"),
			equipment: [
				{ id: "join_1", gymId: "gym_123", equipmentId: "rack" },
				{ id: "join_2", gymId: "gym_123", equipmentId: "barbell" },
			],
		});

		expect(gym).toEqual({
			id: "gym_123",
			userId: "user_123",
			name: "Home Gym",
			createdAt: "2026-04-01T00:00:00.000Z",
			updatedAt: "2026-04-02T00:00:00.000Z",
			equipmentIds: ["rack", "barbell"],
		});
		expect(gym).not.toHaveProperty("equipment");
	});
});
