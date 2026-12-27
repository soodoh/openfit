import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import type { useGymEquipmentFilter } from "@/hooks/use-gym-equipment-filter";

/** Says why a gym's exercises aren't listed yet, and offers a retry after a failure. */
export function GymEquipmentFeedback({
	filter,
	inputRef,
}: {
	filter: ReturnType<typeof useGymEquipmentFilter>;
	/**
	 * The input of a popover list that closes when it blurs. Focus stays on it
	 * through a press, and Tab from the retry carries on from it.
	 */
	inputRef?: RefObject<HTMLInputElement | null>;
}): ReactNode {
	const { awaitingEquipment, failed, isFetching, retryRef, retrying, retry } =
		filter;
	// The popover would keep Tab cycling inside itself
	const handleTab = (event: KeyboardEvent) => {
		if (event.key !== "Tab") return;
		event.stopPropagation();
		// Shift+Tab stops at the input; Tab moves on to whatever follows it
		if (event.shiftKey) event.preventDefault();
		inputRef?.current?.focus();
	};
	return (
		<InlineFeedback
			message={
				failed
					? "Could not load the gym's equipment."
					: awaitingEquipment || retrying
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
						Retry loading equipment
					</Button>
				)
			}
		/>
	);
}
