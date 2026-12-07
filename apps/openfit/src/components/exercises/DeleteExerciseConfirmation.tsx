import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { useDeleteUserExercise } from "@/hooks";

/** A named, in-overlay confirmation; only its solid button deletes. */
export function DeleteExerciseConfirmation({
	exercise,
	onCancel,
	onDeleted,
	onPendingChange,
}: {
	exercise: { id: string; name: string };
	onCancel: () => void;
	onDeleted: () => void;
	onPendingChange: (pending: boolean) => void;
}): ReactNode {
	const deleteExercise = useDeleteUserExercise();
	const cancelRef = useRef<HTMLButtonElement>(null);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string>();

	useEffect(() => {
		cancelRef.current?.focus();
	}, []);
	useEffect(() => {
		onPendingChange(pending);
	}, [pending, onPendingChange]);

	const confirm = async () => {
		setPending(true);
		setError(undefined);
		try {
			await deleteExercise.mutateAsync(exercise.id);
			setPending(false);
			onDeleted();
		} catch {
			setPending(false);
			setError(
				`Couldn't delete ${exercise.name}. Nothing was removed; try again.`,
			);
		}
	};

	return (
		<>
			<div className="relative min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-5">
				<p className="text-sm">
					This permanently deletes <strong>{exercise.name}</strong> from your
					library. Its sets in your routines and workout logs are deleted too.
				</p>
				<InlineFeedback message={error} error />
			</div>
			<div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t bg-muted/30 px-6 py-4">
				<Button
					ref={cancelRef}
					type="button"
					variant="ghost"
					onClick={onCancel}
					disabled={pending}
				>
					Cancel
				</Button>
				<Button
					type="button"
					variant="destructive"
					onClick={() => void confirm()}
					disabled={pending}
				>
					{pending ? "Deleting…" : "Delete exercise"}
				</Button>
			</div>
		</>
	);
}

export default DeleteExerciseConfirmation;
