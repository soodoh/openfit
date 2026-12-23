import { type ReactNode, type SubmitEvent, useState } from "react";
import { AutocompleteExercise } from "@/components/exercises/AutocompleteExercise";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { useCreateSet } from "@/hooks";
import { toast } from "@/lib/toast";
import type { Exercise, SetGroupWithRelations } from "@/lib/types";
import { MAX_SETS_PER_ADD } from "@/lib/types";

const MIN_SETS = 1;

function getDefaultNumSets(setGroup: SetGroupWithRelations): number {
	const firstExerciseId = setGroup.sets[0]?.exerciseId;
	if (!firstExerciseId) {
		return MIN_SETS;
	}
	const count = setGroup.sets.filter(
		(set) => set.exerciseId === firstExerciseId,
	).length;
	return Math.min(MAX_SETS_PER_ADD, Math.max(MIN_SETS, count));
}

function parseSetCount(value: string, fallback: number): number {
	const parsed = Number.parseInt(value, 10);
	if (!Number.isFinite(parsed)) {
		return fallback;
	}
	return Math.min(MAX_SETS_PER_ADD, Math.max(MIN_SETS, parsed));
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

	const createSetMutation = useCreateSet({ retry: false });

	// Reset only on opening: the group can refetch while a failed add is still
	// waiting to be tried again.
	const [wasOpen, setWasOpen] = useState(open);
	if (open !== wasOpen) {
		setWasOpen(open);
		if (open) {
			setSelectedExercise(undefined);
			setNumSets(String(defaultNumSets));
		}
	}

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
			await createSetMutation.mutateAsync({
				setGroupId: setGroup.id,
				exerciseIds: Array<string>(setsToCreate).fill(selectedExercise.id),
			});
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
							max={MAX_SETS_PER_ADD}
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
