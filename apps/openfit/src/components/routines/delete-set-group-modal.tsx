import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useDeleteSetGroup } from "@/hooks";
import type { WorkoutSetGroup } from "@/lib/types";
export const DeleteSetGroupModal = ({
	open,
	onClose,
	setGroup,
}: {
	open: boolean;
	onClose: () => void;
	setGroup: WorkoutSetGroup;
}): ReactNode => {
	const deleteSetGroupMutation = useDeleteSetGroup();
	return (
		<Dialog
			open={open}
			onOpenChange={(isOpen) => {
				if (!isOpen) {
					onClose();
				}
			}}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Delete Exercise</DialogTitle>
					<DialogDescription>
						Are you sure you want to delete this exercise and its group of sets?
					</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button variant="outline" onClick={onClose}>
						Cancel
					</Button>
					<Button
						variant="destructive"
						onClick={async () => {
							await deleteSetGroupMutation.mutateAsync(setGroup.id);
							onClose();
						}}
					>
						Delete exercise
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
};

export default DeleteSetGroupModal;
