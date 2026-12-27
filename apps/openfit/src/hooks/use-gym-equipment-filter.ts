import type { RefObject } from "react";
import { useGym } from "@/hooks";
import { useInlineRetry } from "@/hooks/use-inline-retry";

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
	const { retryRef, retrying, retry } = useInlineRetry({
		// Removing the gym filter leaves no gym to wait for
		ready: !awaitingEquipment,
		isFetching: gym.isFetching,
		refetch: gym.refetch,
		focusRef,
		resetKey: gymId,
	});
	return {
		equipmentIds,
		awaitingEquipment,
		failed: awaitingEquipment && gym.isError && !retrying,
		isFetching: gym.isFetching,
		retryRef,
		retrying,
		retry,
	};
}
