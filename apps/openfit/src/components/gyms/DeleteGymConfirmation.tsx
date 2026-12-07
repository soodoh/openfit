import { AlertTriangle } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { DeletionPanel } from "@/components/ui/DeletionPanel";
import { DialogFooter } from "@/components/ui/Dialog";
import { useDeleteGym } from "@/hooks";
import type { Gym } from "@/lib/types";

/** The last gym can't be deleted, so this explains how to recover and offers no delete. */
function LastGymGuard({
	gym,
	onCancel,
	onAddGym,
}: {
	gym: Gym;
	onCancel: () => void;
	onAddGym: () => void;
}): ReactNode {
	const backRef = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		backRef.current?.focus();
	}, []);
	return (
		<>
			<div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-6 py-5">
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
			</div>
			<DialogFooter className="border-t bg-muted/30 px-6 py-4">
				<Button ref={backRef} type="button" variant="ghost" onClick={onCancel}>
					Back to gyms
				</Button>
				<Button type="button" variant="outline" onClick={onAddGym}>
					Add gym
				</Button>
			</DialogFooter>
		</>
	);
}

/** A named, in-overlay confirmation, or the last-gym guard when deleting isn't allowed. */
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
	const count = gym.equipmentIds.length;
	if (isLastGym) {
		return <LastGymGuard gym={gym} onCancel={onCancel} onAddGym={onAddGym} />;
	}
	return (
		<DeletionPanel
			action="Delete gym"
			failure={`Couldn't delete ${gym.name}. Nothing was removed; try again.`}
			onConfirm={() => deleteGym.mutateAsync(gym.id)}
			onCancel={onCancel}
			onDeleted={onDeleted}
			onPendingChange={onPendingChange}
		>
			<p className="text-sm">
				This permanently removes <strong>{gym.name}</strong> and its equipment
				list ({count} {count === 1 ? "item" : "items"}). Workouts and exercises
				are kept.
			</p>
			{isDefault && (
				<p className="text-sm text-muted-foreground">
					It’s your default gym. You can choose another default afterward.
				</p>
			)}
		</DeletionPanel>
	);
}

export default DeleteGymConfirmation;
