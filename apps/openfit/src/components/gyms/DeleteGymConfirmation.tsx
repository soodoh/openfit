import { AlertTriangle } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { useDeleteGym } from "@/hooks";
import type { Gym } from "@/lib/types";

/**
 * A named, in-overlay confirmation. The last gym can't be deleted: the guard explains how to
 * recover and offers no final delete action.
 */
export function DeleteGymConfirmation({
	gym,
	isLastGym,
	isDefault,
	onCancel,
	onAddGym,
	onDeleted,
	onPendingChange,
}: {
	gym: Gym;
	isLastGym: boolean;
	isDefault: boolean;
	onCancel: () => void;
	onAddGym: () => void;
	onDeleted: () => void;
	onPendingChange: (pending: boolean) => void;
}): ReactNode {
	const deleteGym = useDeleteGym();
	const cancelRef = useRef<HTMLButtonElement>(null);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | undefined>(undefined);
	const count = gym.equipmentIds.length;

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
			await deleteGym.mutateAsync(gym.id);
			setPending(false);
			onDeleted();
		} catch {
			setPending(false);
			setError(`Couldn't delete ${gym.name}. Nothing was removed; try again.`);
		}
	};

	return (
		<>
			<div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-5">
				{isLastGym ? (
					<div className="flex items-start gap-3 rounded-inset bg-destructive-bg px-3 py-3 text-sm text-destructive-fg">
						<AlertTriangle
							aria-hidden="true"
							className="mt-0.5 size-4 shrink-0"
						/>
						<p>
							<strong>{gym.name}</strong> is your only gym, so it can’t be
							deleted. Add another gym first, then delete this one.
						</p>
					</div>
				) : (
					<>
						<p className="text-sm">
							This permanently removes <strong>{gym.name}</strong> and its
							equipment list ({count} {count === 1 ? "item" : "items"}).
							Workouts and exercises are kept.
						</p>
						{isDefault && (
							<p className="text-sm text-muted-foreground">
								It’s your default gym. You can choose another default afterward.
							</p>
						)}
					</>
				)}
				<InlineFeedback message={error} error />
			</div>
			<div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t bg-muted/30 px-6 py-4">
				{isLastGym ? (
					<>
						<Button
							ref={cancelRef}
							type="button"
							variant="ghost"
							onClick={onCancel}
						>
							Back to gyms
						</Button>
						<Button type="button" variant="outline" onClick={onAddGym}>
							Add gym
						</Button>
					</>
				) : (
					<>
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
							{pending ? "Deleting…" : "Delete gym"}
						</Button>
					</>
				)}
			</div>
		</>
	);
}

export default DeleteGymConfirmation;
