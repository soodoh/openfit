import { useRef, useState } from "react";
import type { ExerciseWithRelations } from "@/hooks";
import { useAdminDeleteExercise, useAdminExercisesPaginated } from "@/hooks";
import { cn } from "@/lib/utils";
import { AdminCollection, type AdminColumn } from "./AdminCollection";
import { DeleteRecordDialog } from "./DeleteRecordDialog";
import { ExerciseFormModal } from "./ExerciseFormModal";
import { RecordActions } from "./RecordActions";
import { useAdminPaging } from "./use-admin-paging";

const levelStyles = {
	beginner: "bg-active-bg text-active-fg",
	intermediate: "bg-warning-bg text-warning-fg",
	expert: "bg-secondary text-secondary-foreground",
};

const columns: Array<AdminColumn<ExerciseWithRelations>> = [
	{
		header: "Level",
		cell: (exercise) => (
			<span
				className={cn(
					"inline-flex rounded-full px-2 text-xs font-semibold leading-5",
					levelStyles[exercise.level],
				)}
			>
				{exercise.level}
			</span>
		),
	},
	{ header: "Category", cell: (exercise) => exercise.category?.name ?? null },
	{ header: "Equipment", cell: (exercise) => exercise.equipment?.name ?? null },
	{
		header: "Primary muscles",
		cell: (exercise) =>
			exercise.primaryMuscles
				.filter(Boolean)
				.map((muscle) => muscle.name)
				.join(", ") || null,
	},
];

export function ExerciseTable() {
	const paging = useAdminPaging();
	const headingRef = useRef<HTMLHeadingElement>(null);
	const triggerRef = useRef<HTMLElement | null>(null);
	const [formModalOpen, setFormModalOpen] = useState(false);
	const [editExercise, setEditExercise] = useState<
		ExerciseWithRelations | undefined
	>(undefined);
	const [deleteExercise, setDeleteExercise] = useState<
		ExerciseWithRelations | undefined
	>(undefined);
	const query = useAdminExercisesPaginated(paging.params);
	const deleteExerciseMutation = useAdminDeleteExercise();
	const handleCloseForm = () => {
		setFormModalOpen(false);
		setEditExercise(undefined);
	};
	return (
		<>
			<AdminCollection
				title="Exercises"
				description="Manage the shared exercise catalog."
				headingRef={headingRef}
				add={{
					label: "Add exercise",
					onAdd: (trigger) => {
						triggerRef.current = trigger;
						setEditExercise(undefined);
						setFormModalOpen(true);
					},
				}}
				query={query}
				paging={paging}
				nameHeader="Name"
				getName={(exercise) => exercise.name}
				columns={columns}
				renderActions={(exercise) => (
					<RecordActions
						name={exercise.name}
						editLabel={`Edit exercise ${exercise.name}`}
						onEdit={(trigger) => {
							triggerRef.current = trigger;
							setEditExercise(exercise);
							setFormModalOpen(true);
						}}
						onDelete={(trigger) => {
							triggerRef.current = trigger;
							setDeleteExercise(exercise);
						}}
					/>
				)}
			/>

			<ExerciseFormModal
				open={formModalOpen}
				onClose={handleCloseForm}
				exercise={editExercise}
				returnFocusRef={triggerRef}
			/>

			<DeleteRecordDialog
				noun="exercise"
				name={deleteExercise?.name}
				consequence="Sets that use it in workouts and routines are also deleted."
				returnFocusRef={triggerRef}
				onConfirm={async () => {
					if (deleteExercise) {
						await deleteExerciseMutation.mutateAsync(deleteExercise.id);
					}
				}}
				onClose={(deleted) => {
					// The row and its menu are gone; continue from the collection heading.
					if (deleted) triggerRef.current = headingRef.current;
					setDeleteExercise(undefined);
				}}
			/>
		</>
	);
}

export default ExerciseTable;
