import { Loader2 } from "lucide-react";
import { type RefObject, useEffect, useId, useRef, useState } from "react";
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
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import type { LookupItem } from "@/lib/types";

type LookupFormModalProps = {
	open: boolean;
	onClose: () => void;
	/** Singular collection name, such as "Equipment" or "Muscle Group". */
	title: string;
	item: LookupItem | undefined;
	onSubmit: (name: string) => Promise<void>;
	isPending: boolean;
	returnFocusRef?: RefObject<HTMLElement | null>;
};
export function LookupFormModal({
	open,
	onClose,
	title,
	item,
	onSubmit,
	isPending,
	returnFocusRef,
}: LookupFormModalProps) {
	const id = useId();
	const inputRef = useRef<HTMLInputElement>(null);
	const [name, setName] = useState(item?.name ?? "");
	const [error, setError] = useState<string | undefined>(undefined);
	const [invalid, setInvalid] = useState(false);

	useEffect(() => {
		if (!open) {
			return;
		}
		setName(item?.name ?? "");
		setError(undefined);
		setInvalid(false);
	}, [item?.name, open]);

	const noun = title.toLowerCase();
	const isEditMode = Boolean(item);
	const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
		e.preventDefault();
		if (isPending) {
			return;
		}
		setError(undefined);
		setInvalid(false);
		const trimmedName = name.trim();
		if (!trimmedName) {
			setError(`${title} name is required`);
			setInvalid(true);
			inputRef.current?.focus();
			return;
		}
		try {
			await onSubmit(trimmedName);
		} catch (caughtError) {
			setError(
				caughtError instanceof Error
					? caughtError.message
					: `Failed to ${isEditMode ? "update" : "create"} ${noun}`,
			);
		}
	};
	return (
		<Dialog open={open} onOpenChange={() => onClose()}>
			<DialogContent
				dirty={isPending || name !== (item?.name ?? "")}
				returnFocusRef={returnFocusRef}
				className="sm:max-w-md"
			>
				<form onSubmit={handleSubmit} noValidate className="grid gap-4">
					<DialogHeader>
						<DialogTitle>
							{isEditMode ? `Edit ${noun}` : `Add ${noun}`}
						</DialogTitle>
						<DialogDescription>
							{isEditMode
								? `Update the name of “${item?.name}”.`
								: `Create a shared ${noun} name.`}
						</DialogDescription>
					</DialogHeader>

					<div className="grid gap-2">
						<Label htmlFor={`${id}-name`}>Name</Label>
						<Input
							ref={inputRef}
							id={`${id}-name`}
							autoComplete="off"
							value={name}
							aria-invalid={invalid || undefined}
							aria-describedby={`${id}-feedback`}
							onChange={(e) => {
								setName(e.target.value);
								setInvalid(false);
							}}
						/>
						<InlineFeedback id={`${id}-feedback`} error message={error} />
					</div>

					<DialogFooter>
						<Button type="button" variant="outline" onClick={onClose}>
							Cancel
						</Button>
						<Button
							type="submit"
							aria-disabled={isPending || undefined}
							className="aria-disabled:opacity-70"
						>
							{isPending ? (
								<>
									<Loader2 aria-hidden="true" className="animate-spin" />
									Saving…
								</>
							) : isEditMode ? (
								"Save changes"
							) : (
								`Add ${noun}`
							)}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
export default LookupFormModal;
