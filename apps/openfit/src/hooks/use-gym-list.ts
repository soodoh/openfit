import type { RefObject } from "react";
import { useGyms } from "@/hooks";
import { hasFailedWithoutData, useInlineRetry } from "@/hooks/use-inline-retry";

/**
 * The gyms an equipment menu offers, and what its button reads. The list loads
 * apart from the gym's equipment, so a filter can apply before its gym has a
 * name here: the label reads "All" only when no filter applies.
 */
export function useGymList({
	gymId,
	chosenGymId,
	awaitingDefaultGym,
	focusRef,
}: {
	/** The gym filtering the list, chosen or default. */
	gymId: string | undefined;
	chosenGymId: string | undefined;
	awaitingDefaultGym: boolean;
	focusRef: RefObject<HTMLElement | null>;
}) {
	const gyms = useGyms();
	const { retryRef, failed, retrying, retry } = useInlineRetry({
		failed: hasFailedWithoutData(gyms),
		ready: gyms.data !== undefined,
		isFetching: gyms.isFetching,
		refetch: gyms.refetch,
		focusRef,
	});
	const label = () => {
		if (awaitingDefaultGym) return "Default gym";
		if (!gymId || gymId === "all") return "All";
		const name = gyms.data?.find((gym) => gym.id === gymId)?.name;
		return name ?? (chosenGymId ? "Selected gym" : "Default gym");
	};
	return {
		gyms: gyms.data,
		label: label(),
		failed,
		isFetching: gyms.isFetching,
		retryRef,
		retrying,
		retry,
	};
}
