import { Loader2 } from "lucide-react";
import { type ReactNode, type RefObject, useState } from "react";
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

/** Names the target, keeps it on failure, and leaves deletion to an explicit action. */
export function ConfirmDeletion({
	open,
	onClose,
	target,
	detail,
	action,
	onConfirm,
	returnFocusRef,
}: {
	open: boolean;
	onClose: () => void;
	target: string;
	detail: string;
	action: string;
	onConfirm: () => Promise<unknown>;
	returnFocusRef?: RefObject<HTMLElement | null>;
}): ReactNode {
	const [isPending, setIsPending] = useState(false);
	const [error, setError] = useState<string>();
	const confirm = async () => {
		setIsPending(true);
		setError(undefined);
		try {
			await onConfirm();
			onClose();
		} catch (failure) {
			setError(
				failure instanceof Error && failure.message
					? failure.message
					: "Couldn't delete. Try again.",
			);
		} finally {
			setIsPending(false);
		}
	};
	return (
		<Dialog
			open={open}
			onOpenChange={(isOpen) => {
				if (!isOpen) {
					setError(undefined);
					onClose();
				}
			}}
		>
			<DialogContent
				role="alertdialog"
				dirty={isPending}
				returnFocusRef={returnFocusRef}
				className="sm:max-w-md"
			>
				<DialogHeader>
					<DialogTitle className="wrap-break-word">
						Delete {target}?
					</DialogTitle>
					<DialogDescription>{detail}</DialogDescription>
				</DialogHeader>
				<InlineFeedback message={error} error />
				<DialogFooter>
					<Button type="button" variant="outline" onClick={onClose}>
						Cancel
					</Button>
					<Button
						type="button"
						variant="destructive"
						disabled={isPending}
						onClick={() => void confirm()}
					>
						{isPending && (
							<Loader2 aria-hidden="true" className="animate-spin" />
						)}
						{action}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
