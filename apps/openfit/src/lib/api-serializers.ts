import { serializeTimestamp } from "@/lib/serialize-timestamp";

type SerializableGym = {
	id: string;
	userId: string;
	name: string;
	createdAt: Date | string;
	updatedAt: Date | string;
	equipment: Array<{ equipmentId: string } & Record<string, unknown>>;
};

export function serializeGym(gym: SerializableGym) {
	return {
		id: gym.id,
		userId: gym.userId,
		name: gym.name,
		createdAt: serializeTimestamp(gym.createdAt),
		updatedAt: serializeTimestamp(gym.updatedAt),
		equipmentIds: gym.equipment.map((entry) => entry.equipmentId),
	};
}
