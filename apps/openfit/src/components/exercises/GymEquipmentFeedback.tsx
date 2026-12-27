import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import type { useDefaultGym } from "@/hooks/use-default-gym";
import type { useGymEquipmentFilter } from "@/hooks/use-gym-equipment-filter";

/** Says why a gym's exercises aren't listed yet, and offers a retry after a failure. */
export function GymEquipmentFeedback({
	filter,
	defaultGym,
	inputRef,
	previousRef,
}: {
	filter: ReturnType<typeof useGymEquipmentFilter>;
	/** For a list that applies the default gym, which has to be loaded first. */
	defaultGym?: ReturnType<typeof useDefaultGym>;
	/**
	 * The input of a popover list that closes when it blurs. Focus stays on it
	 * through a press, and Tab from the retry carries on from it.
	 */
	inputRef?: RefObject<HTMLInputElement | null>;
	/** The control before the retry in that popover, where Shift+Tab goes back. */
	previousRef?: RefObject<HTMLElement | null>;
}): ReactNode {
	// Stays with the default gym through its retry, so that focus can move on
	const recoveringDefaultGym = Boolean(
		defaultGym?.awaitingDefaultGym || defaultGym?.retrying,
	);
	const { failed, isFetching, retryRef, retrying, retry } =
		defaultGym && recoveringDefaultGym ? defaultGym : filter;
	const loading = recoveringDefaultGym || filter.awaitingEquipment || retrying;
	// The popover would keep Tab cycling inside itself
	const handleTab = (event: KeyboardEvent) => {
		if (event.key !== "Tab") return;
		event.stopPropagation();
		if (event.shiftKey) {
			event.preventDefault();
			previousRef?.current?.focus();
			return;
		}
		// Focused from the input, Tab moves on to whatever follows it
		inputRef?.current?.focus();
	};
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
					<Button
						ref={retryRef}
						type="button"
						variant="outline"
						size="sm"
						className="mt-2"
						aria-disabled={isFetching || retrying}
						onMouseDown={
							inputRef ? (event) => event.preventDefault() : undefined
						}
						onKeyDown={inputRef ? handleTab : undefined}
						onClick={() => void retry()}
					>
						{recoveringDefaultGym
							? "Retry loading default gym"
							: "Retry loading equipment"}
					</Button>
				)
			}
		/>
	);
}
