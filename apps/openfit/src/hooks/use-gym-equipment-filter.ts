import type { RefObject } from "react";
import { useGym } from "@/hooks";
import { useQueryRetry } from "@/hooks/use-inline-retry";

/**
 * The equipment to filter exercises by for a chosen gym. While `awaitingEquipment`
 * is true a list would be unfiltered, so show none.
 */
export function useGymEquipmentFilter(
	gymId: string | undefined,
	focusRef: RefObject<HTMLElement | null>,
) {
	const gym = useGym(gymId);
	const equipmentIds = gymId ? gym.data?.equipmentIds : undefined;
	const awaitingEquipment = Boolean(gymId) && !equipmentIds;
	const gymRetry = useQueryRetry(gym, {
		focusRef,
		// Removing the gym filter leaves no gym to wait for
		needed: Boolean(gymId),
		resetKey: gymId,
	});
	return {
		equipmentIds,
		awaitingEquipment,
		...gymRetry,
	};
}
