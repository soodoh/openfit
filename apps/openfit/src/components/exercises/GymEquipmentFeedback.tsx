import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import type { useDefaultGym } from "@/hooks/use-default-gym";
import type { useGymEquipmentFilter } from "@/hooks/use-gym-equipment-filter";
import type { useGymList } from "@/hooks/use-gym-list";

/**
 * For a retry inside a popover list that closes when its input blurs. Focus stays
 * on the input through a press, and the popover routes Tab by hand.
 */
type Popover = {
	onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
};

function RetryButton({
	ref,
	label,
	busy,
	retry,
	popover,
}: {
	ref: RefObject<HTMLButtonElement | null>;
	label: string;
	busy: boolean;
	retry: () => Promise<void>;
	popover?: Popover;
}): ReactNode {
	return (
		<Button
			ref={ref}
			type="button"
			variant="outline"
			size="sm"
			className="mt-2"
			aria-disabled={busy}
			onMouseDown={popover ? (event) => event.preventDefault() : undefined}
			onKeyDown={popover?.onKeyDown}
			onClick={() => void retry()}
		>
			{label}
		</Button>
	);
}

/** Says why a gym's exercises aren't listed yet, and offers a retry after a failure. */
export function GymEquipmentFeedback({
	filter,
	defaultGym,
	popover,
}: {
	filter: ReturnType<typeof useGymEquipmentFilter>;
	/** For a list that applies the default gym, which has to be loaded first. */
	defaultGym?: ReturnType<typeof useDefaultGym>;
	popover?: Popover;
}): ReactNode {
	// Stays with the default gym through its retry, so that focus can move on
	const recoveringDefaultGym = Boolean(
		defaultGym?.awaitingDefaultGym || defaultGym?.retrying,
	);
	const { failed, isFetching, retryRef, retrying, retry } =
		defaultGym && recoveringDefaultGym ? defaultGym : filter;
	const loading = recoveringDefaultGym || filter.awaitingEquipment || retrying;
	return (
		<InlineFeedback
			message={
				failed
					? recoveringDefaultGym
						? "Could not load your default gym."
						: "Could not load the gym's equipment."
					: loading
						? "Loading exercises…"
						: undefined
			}
			error={failed}
			action={
				(failed || retrying) && (
					<RetryButton
						ref={retryRef}
						label={
							recoveringDefaultGym
								? "Retry loading default gym"
								: "Retry loading equipment"
						}
						busy={isFetching || retrying}
						retry={retry}
						popover={popover}
					/>
				)
			}
		/>
	);
}

/** Says that the list of gyms could not be loaded, and offers a retry. */
export function GymListFeedback({
	list,
	popover,
}: {
	list: Pick<
		ReturnType<typeof useGymList>,
		"failed" | "isFetching" | "retryRef" | "retrying" | "retry"
	>;
	popover?: Popover;
}): ReactNode {
	const { failed, isFetching, retryRef, retrying, retry } = list;
	return (
		<InlineFeedback
			message={
				failed
					? "Could not load your gyms."
					: retrying
						? "Loading gyms…"
						: undefined
			}
			error={failed}
			action={
				(failed || retrying) && (
					<RetryButton
						ref={retryRef}
						label="Retry loading gyms"
						busy={isFetching || retrying}
						retry={retry}
						popover={popover}
					/>
				)
			}
		/>
	);
}
