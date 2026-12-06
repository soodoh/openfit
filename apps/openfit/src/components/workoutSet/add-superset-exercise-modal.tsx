import { type ReactNode, type SubmitEvent, useEffect, useState } from "react";
import { AutocompleteExercise } from "@/components/exercises/autocomplete-exercise";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCreateSet, useUpdateSetGroup } from "@/hooks";
import { toast } from "@/lib/toast";
import type { Exercise, SetGroupWithRelations } from "@/lib/types";
import { SetGroupType } from "@/lib/types";

const MIN_SETS = 1;
const MAX_SETS = 20;

function getDefaultNumSets(setGroup: SetGroupWithRelations): number {
	const firstExerciseId = setGroup.sets[0]?.exerciseId;
	if (!firstExerciseId) {
		return MIN_SETS;
	}
	const count = setGroup.sets.filter(
		(set) => set.exerciseId === firstExerciseId,
	).length;
	return Math.min(MAX_SETS, Math.max(MIN_SETS, count));
}

function parseSetCount(value: string, fallback: number): number {
	const parsed = Number.parseInt(value, 10);
	if (!Number.isFinite(parsed)) {
		return fallback;
	}
	return Math.min(MAX_SETS, Math.max(MIN_SETS, parsed));
}

export const AddSupersetExerciseModal = ({
	open,
	onClose,
	setGroup,
}: {
	open: boolean;
	onClose: () => void;
	setGroup: SetGroupWithRelations;
}): ReactNode => {
	const defaultNumSets = getDefaultNumSets(setGroup);
	const [selectedExercise, setSelectedExercise] = useState<
		Exercise | undefined
	>(undefined);
	const [numSets, setNumSets] = useState<string>(String(defaultNumSets));
	const [isSubmitting, setIsSubmitting] = useState(false);

	const updateSetGroupMutation = useUpdateSetGroup();
	const createSetMutation = useCreateSet();

	useEffect(() => {
		if (open) {
			setSelectedExercise(undefined);
			setNumSets(String(defaultNumSets));
		}
	}, [open, defaultNumSets]);

	const handleOpenChange = (nextOpen: boolean) => {
		if (!nextOpen && !isSubmitting) {
			onClose();
		}
	};

	const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!selectedExercise || isSubmitting) {
			return;
		}
		const setsToCreate = parseSetCount(numSets, defaultNumSets);
		setIsSubmitting(true);
		try {
			if (setGroup.type !== SetGroupType.SUPERSET) {
				await updateSetGroupMutation.mutateAsync({
					id: setGroup.id,
					type: SetGroupType.SUPERSET,
				});
			}
			for (let index = 0; index < setsToCreate; index += 1) {
				await createSetMutation.mutateAsync({
					setGroupId: setGroup.id,
					exerciseId: selectedExercise.id,
				});
			}
			toast.success({
				title: "Exercise added to superset",
				description: `Added ${setsToCreate} ${setsToCreate === 1 ? "set" : "sets"} of ${selectedExercise.name}`,
			});
			onClose();
		} catch (error) {
			toast.error({
				title: "Failed to add exercise to superset",
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			setIsSubmitting(false);
		}
	};

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogContent
				dirty={
					isSubmitting ||
					Boolean(selectedExercise) ||
					numSets !== String(defaultNumSets)
				}
				className="sm:max-w-md"
			>
				<DialogHeader>
					<DialogTitle>Add Exercise to Superset</DialogTitle>
					<DialogDescription>
						Pair another exercise with this group to perform back-to-back.
					</DialogDescription>
				</DialogHeader>
				<form onSubmit={handleSubmit} className="flex flex-col gap-4">
					<div className="flex flex-col gap-2">
						<Label>Exercise</Label>
						<AutocompleteExercise
							value={selectedExercise}
							onChange={setSelectedExercise}
						/>
					</div>
					<div className="flex flex-col gap-2">
						<Label htmlFor="superset-num-sets">Number of sets</Label>
						<Input
							id="superset-num-sets"
							type="number"
							min={MIN_SETS}
							max={MAX_SETS}
							value={numSets}
							onChange={(event) => setNumSets(event.target.value)}
							disabled={isSubmitting}
						/>
					</div>
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={onClose}
							disabled={isSubmitting}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={!selectedExercise || isSubmitting}>
							{isSubmitting ? "Adding..." : "Add to Superset"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
};

export default AddSupersetExerciseModal;
