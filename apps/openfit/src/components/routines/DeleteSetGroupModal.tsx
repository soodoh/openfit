import type { ReactNode, RefObject } from "react";
import { ConfirmDeletion } from "@/components/ui/ConfirmDeletion";
import { useDeleteSetGroup } from "@/hooks";
import type { WorkoutSetGroup } from "@/lib/types";

export const DeleteSetGroupModal = ({
	open,
	onClose,
	setGroup,
	groupTitle,
	onDeleted,
	returnFocusRef,
}: {
	open: boolean;
	onClose: () => void;
	setGroup: WorkoutSetGroup & { sets?: unknown[] };
	/** The exercise or superset being deleted, named in the confirmation. */
	groupTitle: string;
	/** Chooses where focus returns once the group is gone. */
	onDeleted?: (returnFocus: RefObject<HTMLElement | null>) => void;
	returnFocusRef?: RefObject<HTMLElement | null>;
}): ReactNode => {
	const deleteSetGroupMutation = useDeleteSetGroup();
	const setCount = setGroup.sets?.length ?? 0;
	return (
		<ConfirmDeletion
			open={open}
			onClose={onClose}
			title={`Delete ${groupTitle}?`}
			description={`This removes the exercise and its ${setCount} ${setCount === 1 ? "set" : "sets"}.`}
			action="Delete exercise"
			returnFocusRef={returnFocusRef}
			onConfirm={async () => {
				await deleteSetGroupMutation.mutateAsync(setGroup.id);
				if (returnFocusRef) onDeleted?.(returnFocusRef);
			}}
		/>
	);
};

export default DeleteSetGroupModal;
