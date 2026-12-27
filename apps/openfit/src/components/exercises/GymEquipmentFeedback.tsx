import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import type { useGymEquipmentFilter } from "@/hooks/use-gym-equipment-filter";

/** Says why a gym's exercises aren't listed yet, and offers a retry after a failure. */
export function GymEquipmentFeedback({
	filter,
	keepFocus = false,
}: {
	filter: ReturnType<typeof useGymEquipmentFilter>;
	/** Leave focus where it is on press, for a list that closes on blur. */
	keepFocus?: boolean;
}): ReactNode {
	const { awaitingEquipment, failed, isFetching, retryRef, retrying, retry } =
		filter;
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
							keepFocus ? (event) => event.preventDefault() : undefined
						}
						onClick={() => void retry()}
					>
						Retry loading equipment
					</Button>
				)
			}
		/>
	);
}
