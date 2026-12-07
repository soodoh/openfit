import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { DeleteButton } from "@/components/ui/DeleteButton";
import { DialogFooter } from "@/components/ui/Dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { useDeletion } from "@/components/ui/use-deletion";

/**
 * A named confirmation that replaces an open dialog's content and starts on Cancel. It
 * reports pending through `onPendingChange`, so the host dialog can ignore close requests
 * until the deletion settles; a failure keeps the panel open with `failure`.
 */
export function DeletionPanel({
	children,
	action,
	failure,
	onConfirm,
	onCancel,
	onDeleted,
	onPendingChange,
}: {
	/** What will be deleted, and what else goes with it. */
	children: ReactNode;
	action: string;
	failure: string;
	onConfirm: () => Promise<unknown>;
	onCancel: () => void;
	onDeleted: () => void;
	onPendingChange: (pending: boolean) => void;
}): ReactNode {
	const cancelRef = useRef<HTMLButtonElement>(null);
	const { pending, error, confirm } = useDeletion({
		onConfirm,
		onDeleted,
		describeFailure: () => failure,
		onPendingChange,
	});
	useEffect(() => {
		cancelRef.current?.focus();
	}, []);
	return (
		<>
			<div className="relative min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-5">
				{children}
				<InlineFeedback message={error} error />
			</div>
			<DialogFooter className="border-t bg-muted/30 px-6 py-4">
				<Button
					ref={cancelRef}
					type="button"
					variant="ghost"
					disabled={pending}
					onClick={onCancel}
				>
					Cancel
				</Button>
				<DeleteButton
					action={action}
					pending={pending}
					onConfirm={() => void confirm()}
				/>
			</DialogFooter>
		</>
	);
}
