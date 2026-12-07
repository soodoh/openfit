import { Loader2 } from "lucide-react";
import { type RefObject, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";

type DeleteRecordDialogProps = {
	/** Lowercase record type, such as "exercise" or "muscle group". */
	noun: string;
	/** The record to delete; the dialog is closed while undefined. */
	name: string | undefined;
	/** An existing data effect to explain before the permanence warning. */
	consequence?: string;
	onConfirm: () => Promise<unknown>;
	/** Called with true after a successful deletion. */
	onClose: (deleted: boolean) => void;
	returnFocusRef: RefObject<HTMLElement | null>;
};

/** Names the exact record, starts on Cancel, and keeps the record in view after a failure. */
export function DeleteRecordDialog({
	noun,
	name,
	consequence,
	onConfirm,
	onClose,
	returnFocusRef,
}: DeleteRecordDialogProps) {
	const cancelRef = useRef<HTMLButtonElement>(null);
	const [error, setError] = useState<string | undefined>(undefined);
	const [pending, setPending] = useState(false);
	// Keep naming the record while the closing dialog fades out.
	const shownName = useRef(name);
	if (name !== undefined) shownName.current = name;
	const close = (deleted: boolean) => {
		setError(undefined);
		onClose(deleted);
	};
	const handleDelete = async () => {
		if (pending) return;
		setError(undefined);
		setPending(true);
		try {
			await onConfirm();
			setPending(false);
			close(true);
		} catch (caughtError) {
			setPending(false);
			setError(
				caughtError instanceof Error
					? caughtError.message
					: `Failed to delete ${noun}`,
			);
		}
	};
	return (
		<Dialog
			open={name !== undefined}
			onOpenChange={(open) => {
				if (!open && !pending) close(false);
			}}
		>
			<DialogContent
				dirty={pending}
				returnFocusRef={returnFocusRef}
				className="sm:max-w-md"
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					cancelRef.current?.focus();
				}}
			>
				<DialogHeader>
					<DialogTitle>Delete {noun}?</DialogTitle>
					<DialogDescription>
						“{shownName.current}” will be permanently removed.
						{consequence ? ` ${consequence}` : ""} This action cannot be undone.
					</DialogDescription>
				</DialogHeader>
				<InlineFeedback error message={error} />
				<DialogFooter>
					<Button
						ref={cancelRef}
						type="button"
						variant="outline"
						disabled={pending}
						onClick={() => close(false)}
					>
						Cancel
					</Button>
					<Button
						type="button"
						variant="destructive"
						aria-disabled={pending || undefined}
						className="aria-disabled:opacity-70"
						onClick={() => void handleDelete()}
					>
						{pending ? (
							<>
								<Loader2 aria-hidden="true" className="animate-spin" />
								Deleting…
							</>
						) : (
							`Delete ${noun}`
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

export default DeleteRecordDialog;
