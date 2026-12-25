import type { ReactNode, RefObject } from "react";
import { ConfirmDeletion } from "@/components/ui/ConfirmDeletion";
import { useDeleteSetGroup } from "@/hooks";
import type { WorkoutSetGroup } from "@/lib/types";
import type { WorkoutOwner } from "@/lib/workout-plan";

export const DeleteSetGroupModal = ({
	open,
	onClose,
	setGroup,
	owner,
	groupTitle,
	chooseReturnFocus,
	returnFocusRef,
}: {
	open: boolean;
	onClose: () => void;
	setGroup: WorkoutSetGroup;
	/** The session or routine day this group is in. */
	owner: WorkoutOwner;
	/** The exercise or superset being deleted, named in the confirmation. */
	groupTitle: string;
	/** Picks where focus returns once the group is gone. */
	chooseReturnFocus?: () => HTMLElement | null;
	returnFocusRef?: RefObject<HTMLElement | null>;
}): ReactNode => {
	const deleteSetGroupMutation = useDeleteSetGroup();
	const setCount = setGroup.sets.length;
	return (
		<ConfirmDeletion
			open={open}
			onClose={onClose}
			title={`Delete ${groupTitle}?`}
			description={`This removes the exercise and its ${setCount} ${setCount === 1 ? "set" : "sets"}.`}
			action="Delete exercise"
			returnFocusRef={returnFocusRef}
			onConfirm={async () => {
				// Picked first: the refreshed workout can remove this dialog, with its
				// group, before the delete settles.
				if (returnFocusRef) {
					returnFocusRef.current = chooseReturnFocus?.() ?? null;
				}
				try {
					await deleteSetGroupMutation.mutateAsync({
						id: setGroup.id,
						owner,
					});
				} catch (error) {
					if (returnFocusRef) returnFocusRef.current = null;
					throw error;
				}
			}}
		/>
	);
};

export default DeleteSetGroupModal;
