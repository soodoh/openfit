import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { useDeleteSession } from "@/hooks";
export const DeleteSessionModal = ({
	open,
	onClose,
	sessionId,
}: {
	open: boolean;
	onClose: () => void;
	sessionId: string;
}): ReactNode => {
	const deleteSessionMutation = useDeleteSession();
	return (
		<Dialog open={open} onOpenChange={onClose}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Delete Session</DialogTitle>
					<DialogDescription>
						Are you sure you want to delete this workout session?
					</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button variant="outline" onClick={onClose}>
						Cancel
					</Button>
					<Button
						variant="destructive"
						onClick={async () => {
							await deleteSessionMutation.mutateAsync(sessionId);
							onClose();
						}}
					>
						Delete session
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
};

export default DeleteSessionModal;
