import type { ReactNode } from "react";
import { DeletionPanel } from "@/components/ui/DeletionPanel";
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
	return (
		<DeletionPanel
			action="Delete exercise"
			failure={`Couldn't delete ${exercise.name}. Nothing was removed; try again.`}
			onConfirm={() => deleteExercise.mutateAsync(exercise.id)}
			onCancel={onCancel}
			onDeleted={onDeleted}
			onPendingChange={onPendingChange}
		>
			<p className="text-sm">
				This removes <strong>{exercise.name}</strong> from your library and
				can't be undone. Workouts and routines that already use it keep their
				sets, history and personal records.
			</p>
		</DeletionPanel>
	);
}

export default DeleteExerciseConfirmation;
