import type { RoutineDto } from "@/lib/api-types";
import {
	type LoadedRoutineDay,
	serializeNestedRoutineDay,
} from "@/lib/contracts/routine-day";
import { serializeTimestamp } from "@/lib/serialize-timestamp";

type SerializableRoutine = Omit<
	RoutineDto,
	"createdAt" | "updatedAt" | "routineDays"
> & {
	createdAt: Date | string;
	updatedAt: Date | string;
	routineDays: LoadedRoutineDay[];
};

type SerializableGym = {
	id: string;
	userId: string;
	name: string;
	createdAt: Date | string;
	updatedAt: Date | string;
	equipment: Array<{ equipmentId: string } & Record<string, unknown>>;
};

export function serializeRoutine(routine: SerializableRoutine): RoutineDto {
	return {
		...routine,
		createdAt: serializeTimestamp(routine.createdAt),
		updatedAt: serializeTimestamp(routine.updatedAt),
		routineDays: routine.routineDays.map(serializeNestedRoutineDay),
	};
}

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
