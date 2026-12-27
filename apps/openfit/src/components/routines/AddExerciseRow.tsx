import { Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { AutocompleteExercise } from "@/components/exercises/AutocompleteExercise";
import { Button } from "@/components/ui/Button";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Input } from "@/components/ui/Input";
import { useCreateSetGroup } from "@/hooks";
import { toast } from "@/lib/toast";
import type { ExerciseSummary, RoutineDayId } from "@/lib/types";
export const AddExerciseRow = ({
	sessionOrDayId,
	isSession,
}: {
	sessionOrDayId: RoutineDayId;
	isSession: boolean;
}): ReactNode => {
	const [exercise, setExercise] = useState<ExerciseSummary | undefined>(
		undefined,
	);
	const [numSets, setNumSets] = useState<string>("1");
	const [isAdding, setIsAdding] = useState(false);
	const [error, setError] = useState<string>();
	const createSetGroupMutation = useCreateSetGroup();
	const handleSubmit = async (event: React.SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!exercise) {
			return;
		}
		setIsAdding(true);
		setError(undefined);
		try {
			await createSetGroupMutation.mutateAsync({
				sessionId: isSession ? sessionOrDayId : undefined,
				routineDayId: isSession ? undefined : sessionOrDayId,
				type: "NORMAL",
				exerciseId: exercise.id,
				numSets: Number.parseInt(numSets, 10),
			});
			setExercise(undefined);
			setNumSets("1");
		} catch (error) {
			const title = "Failed to add exercise";
			const description = error instanceof Error ? error.message : undefined;
			toast.error({ title, description });
			// The toast expires; this stays with the form until the next try.
			setError(description ? `${title}: ${description}` : title);
		} finally {
			setIsAdding(false);
		}
	};
	return (
		<div className="flex flex-col gap-3">
			<form onSubmit={handleSubmit} className="flex items-center gap-3">
				<div className="flex-1 min-w-0">
					<AutocompleteExercise
						value={exercise}
						onChange={(newExercise) => setExercise(newExercise)}
					/>
				</div>
				<div className="flex items-center gap-2">
					<div className="w-16">
						<Input
							type="number"
							placeholder="Sets"
							aria-label="Number of sets"
							value={numSets}
							onChange={(event) => setNumSets(event.target.value)}
							min={1}
							className="h-9 text-center"
						/>
					</div>
					<Button
						type="submit"
						aria-label="Add exercise"
						size="sm"
						disabled={!exercise || isAdding}
						className="gap-1.5"
					>
						<Plus className="h-4 w-4" />
						<span className="hidden sm:inline">Add</span>
					</Button>
				</div>
			</form>
			<InlineFeedback message={error} error />
		</div>
	);
};

export default AddExerciseRow;
