import type { ReactNode } from "react";

import { ConfirmDeletion } from "@/components/ui/ConfirmDeletion";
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
		<ConfirmDeletion
			open={open}
			onClose={onClose}
			title="Delete Session"
			description="Are you sure you want to delete this workout session?"
			action="Delete session"
			onConfirm={() => deleteSessionMutation.mutateAsync(sessionId)}
		/>
	);
};

export default DeleteSessionModal;
