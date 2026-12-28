import type { RefObject } from "react";
import { ConfirmDeletion } from "@/components/ui/ConfirmDeletion";

type DeleteRecordDialogProps = {
	/** Lowercase record type, such as "exercise" or "muscle group". */
	noun: string;
	/** The record to delete; the dialog is closed while undefined. */
	name: string | undefined;
	/** What deleting does to the record, if it isn't removed. */
	outcome?: string;
	/** An existing data effect to explain before the permanence warning. */
	consequence?: string;
	onConfirm: () => Promise<unknown>;
	/** Called with true after a successful deletion. */
	onClose: (deleted: boolean) => void;
	returnFocusRef: RefObject<HTMLElement | null>;
};

/** Admin's wording for the shared deletion confirmation: the record type and its exact name. */
export function DeleteRecordDialog({
	noun,
	name,
	outcome = "will be permanently removed.",
	consequence,
	onConfirm,
	onClose,
	returnFocusRef,
}: DeleteRecordDialogProps) {
	return (
		<ConfirmDeletion
			open={name !== undefined}
			title={`Delete ${noun}?`}
			description={`“${name}” ${outcome}${consequence ? ` ${consequence}` : ""} This action cannot be undone.`}
			action={`Delete ${noun}`}
			failure={`Failed to delete ${noun}`}
			onConfirm={onConfirm}
			onClose={onClose}
			returnFocusRef={returnFocusRef}
		/>
	);
}

export default DeleteRecordDialog;
