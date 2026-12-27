import type { ReactNode } from "react";
import {
	RetryFeedback,
	type RetryPopover,
} from "@/components/ui/RetryFeedback";
import type { useDefaultGym } from "@/hooks/use-default-gym";
import type { useGymEquipmentFilter } from "@/hooks/use-gym-equipment-filter";
import type { InlineRetryState } from "@/hooks/use-inline-retry";

/** Says why a gym's exercises aren't listed yet, and offers a retry after a failure. */
export function GymEquipmentFeedback({
	filter,
	defaultGym,
	popover,
}: {
	filter: ReturnType<typeof useGymEquipmentFilter>;
	/** For a list that applies the default gym, which has to be loaded first. */
	defaultGym?: ReturnType<typeof useDefaultGym>;
	popover?: RetryPopover;
}): ReactNode {
	// Stays with the default gym through its retry, so that focus can move on
	const recoveringDefaultGym = Boolean(
		defaultGym?.awaitingDefaultGym || defaultGym?.retrying,
	);
	return (
		<RetryFeedback
			state={defaultGym && recoveringDefaultGym ? defaultGym : filter}
			errorText={
				recoveringDefaultGym
					? "Could not load your default gym."
					: "Could not load the gym's equipment."
			}
			loadingText="Loading exercises…"
			label={
				recoveringDefaultGym
					? "Retry loading default gym"
					: "Retry loading equipment"
			}
			pending={recoveringDefaultGym || filter.awaitingEquipment}
			popover={popover}
		/>
	);
}

/** Says that the list of gyms could not be loaded, and offers a retry. */
export function GymListFeedback({
	list,
	popover,
}: {
	list: InlineRetryState;
	popover?: RetryPopover;
}): ReactNode {
	return (
		<RetryFeedback
			state={list}
			errorText="Could not load your gyms."
			loadingText="Loading gyms…"
			label="Retry loading gyms"
			popover={popover}
		/>
	);
}
