import { type ReactNode, type RefObject, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { DeleteButton } from "@/components/ui/DeleteButton";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { useDeletion } from "@/components/ui/use-deletion";

/**
 * A standalone confirmation that names what it deletes and starts on Cancel. While the
 * deletion is pending, Cancel, Close, Escape and outside presses do nothing; a failure keeps
 * the target in view with the server's message, or `failure` when there is none.
 */
export function ConfirmDeletion({
	open,
	title,
	description,
	action,
	failure = "Couldn't delete. Try again.",
	onConfirm,
	onClose,
	returnFocusRef,
}: {
	open: boolean;
	title: string;
	description: ReactNode;
	action: string;
	failure?: string;
	onConfirm: () => Promise<unknown>;
	/** Called with true after a successful deletion. */
	onClose: (deleted: boolean) => void;
	returnFocusRef?: RefObject<HTMLElement | null>;
}): ReactNode {
	const cancelRef = useRef<HTMLButtonElement>(null);
	const { pending, error, confirm, clearError } = useDeletion({
		onConfirm,
		onDeleted: () => onClose(true),
		describeFailure: (caught) =>
			caught instanceof Error && caught.message ? caught.message : failure,
	});
	// Keep naming the target while the closing dialog fades out.
	const shown = useRef({ title, description });
	if (open) shown.current = { title, description };
	const cancel = () => {
		if (pending) return;
		clearError();
		onClose(false);
	};
	return (
		<Dialog
			open={open}
			onOpenChange={(isOpen) => {
				if (!isOpen) cancel();
			}}
		>
			<DialogContent
				role="alertdialog"
				returnFocusRef={returnFocusRef}
				className="sm:max-w-md"
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					cancelRef.current?.focus();
				}}
			>
				<DialogHeader>
					<DialogTitle className="wrap-break-word">
						{shown.current.title}
					</DialogTitle>
					<DialogDescription>{shown.current.description}</DialogDescription>
				</DialogHeader>
				<InlineFeedback error message={error} />
				<DialogFooter>
					<Button
						ref={cancelRef}
						type="button"
						variant="outline"
						disabled={pending}
						onClick={cancel}
					>
						Cancel
					</Button>
					<DeleteButton
						action={action}
						pending={pending}
						onConfirm={() => void confirm()}
					/>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
