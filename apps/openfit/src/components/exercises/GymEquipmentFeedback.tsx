import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import type { useDefaultGym } from "@/hooks/use-default-gym";
import type { useGymEquipmentFilter } from "@/hooks/use-gym-equipment-filter";

/** Says why a gym's exercises aren't listed yet, and offers a retry after a failure. */
export function GymEquipmentFeedback({
	filter,
	defaultGym,
	popover,
}: {
	filter: ReturnType<typeof useGymEquipmentFilter>;
	/** For a list that applies the default gym, which has to be loaded first. */
	defaultGym?: ReturnType<typeof useDefaultGym>;
	/**
	 * For a popover list that closes when its input blurs. Focus stays on the
	 * input through a press. Tab from the retry carries on from the input, and
	 * Shift+Tab goes back to the menu button before the retry.
	 */
	popover?: {
		inputRef: RefObject<HTMLInputElement | null>;
		menuRef: RefObject<HTMLButtonElement | null>;
	};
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
			popover?.menuRef.current?.focus();
			return;
		}
		// Focus the input first, so this Tab carries on from there
		popover?.inputRef.current?.focus();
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
							popover ? (event) => event.preventDefault() : undefined
						}
						onKeyDown={popover ? handleTab : undefined}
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
