import { Image } from "@unpic/react";
import { Check, ChevronDown, Dumbbell } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import {
	useGym,
	useGyms,
	useReplaceExercise,
	useSimilarExercises,
	useUserProfile,
} from "@/hooks";
import { useInlineRetry } from "@/hooks/use-inline-retry";
import { useExerciseLookups } from "@/lib/use-exercise-lookups";

type Exercise = {
	id: string;
	name: string;
	imageUrl?: string | null | undefined;
	primaryMuscleIds?: string[];
};
export const ReplaceExerciseModal = ({
	open,
	onClose,
	currentExercise,
	setGroupId,
}: {
	open: boolean;
	onClose: () => void;
	currentExercise: Exercise;
	setGroupId: string;
}): ReactNode => {
	const searchId = useId();
	const searchRef = useRef<HTMLInputElement>(null);
	const [error, setError] = useState<string>();
	const [searchTerm, setSearchTerm] = useState("");
	const [selectedGymId, setSelectedGymId] = useState<string | undefined>(
		undefined,
	);
	const [selectedExercise, setSelectedExercise] = useState<
		Exercise | undefined
	>(undefined);
	const [isPending, setIsPending] = useState(false);
	const { getMuscleGroupNames } = useExerciseLookups();
	const replaceExerciseMutation = useReplaceExercise();
	// Fetch user profile for default gym
	const { data: userProfile } = useUserProfile();
	const { data: userGyms } = useGyms();
	// Fetch selected gym's equipment
	const { data: selectedGym } = useGym(
		selectedGymId && selectedGymId !== "all" ? selectedGymId : undefined,
	);
	// Set selected gym to user's default gym on initial load
	useEffect(() => {
		if (userProfile?.defaultGymId && selectedGymId === undefined) {
			setSelectedGymId(userProfile.defaultGymId);
		}
	}, [selectedGymId, userProfile?.defaultGymId]);
	// Reset state when modal opens
	useEffect(() => {
		if (open) {
			setError(undefined);
			setSearchTerm("");
			setSelectedExercise(undefined);
			setSelectedGymId(undefined);
		}
	}, [open]);
	// Determine equipment IDs for filtering
	const equipmentIdsForFilter =
		selectedGymId === "all" ? undefined : selectedGym?.equipmentIds;
	// Search for similar exercises (same primary muscles, filtered by equipment)
	const {
		data: options,
		isLoading,
		isError,
		isFetching,
		refetch,
	} = useSimilarExercises(currentExercise.primaryMuscleIds, {
		search: searchTerm || undefined,
		equipmentIds: equipmentIdsForFilter,
		excludeExerciseId: currentExercise.id,
	});
	const { retryRef, retrying, retry } = useInlineRetry({
		ready: !isError && options !== undefined,
		isFetching,
		refetch,
		focusRef: searchRef,
	});
	const handleSelect = (exercise: Exercise) => {
		setSelectedExercise(exercise);
	};
	const handleConfirm = async () => {
		if (!selectedExercise) {
			return;
		}
		setIsPending(true);
		setError(undefined);
		try {
			await replaceExerciseMutation.mutateAsync({
				id: setGroupId,
				exerciseId: selectedExercise.id,
			});
			onClose();
		} catch {
			setError("Could not replace the exercise. Try Replace again.");
		} finally {
			setIsPending(false);
		}
	};
	const handleGymChange = (gymId: string) => {
		setSelectedGymId(gymId);
	};
	const selectedGymName =
		selectedGymId && selectedGymId !== "all"
			? userGyms?.find((g) => g.id === selectedGymId)?.name
			: null;
	const gymDisplayName = selectedGymName ?? "All";
	return (
		<Dialog open={open} onOpenChange={() => onClose()}>
			<DialogContent
				mobile="tall"
				dirty={isPending || Boolean(selectedExercise)}
				scroll="body"
				className="gap-4 sm:max-w-[500px]"
			>
				<DialogHeader className="px-6 pt-6 pb-4 shrink-0">
					<DialogTitle>Replace Exercise</DialogTitle>
					<DialogDescription>
						Choose a similar exercise to replace &quot;{currentExercise.name}
						&quot;
					</DialogDescription>
				</DialogHeader>

				<DialogBody className="flex flex-col px-4 pt-2 pb-4">
					<Label htmlFor={searchId} className="mb-2">
						Search exercises
					</Label>
					<Input
						id={searchId}
						ref={searchRef}
						placeholder="Search exercises..."
						value={searchTerm}
						onChange={(e) => setSearchTerm(e.target.value)}
						className="mb-3"
					/>

					{/* Gym Filter */}
					<div className="flex items-center gap-1 px-3 py-2 border rounded-md bg-muted/30 mb-3">
						<span className="text-xs text-muted-foreground">
							Available equipment:
						</span>
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button type="button" variant="ghost" size="sm">
									<span>{gymDisplayName}</span>
									<ChevronDown />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end" className="w-48">
								{userGyms && userGyms.length > 0 ? (
									<>
										{userGyms.map((gym) => (
											<DropdownMenuItem
												key={gym.id}
												onClick={() => handleGymChange(gym.id)}
												className="flex items-center justify-between cursor-pointer"
											>
												<span>{gym.name}</span>
												{selectedGymId === gym.id && (
													<Check className="h-4 w-4 text-primary" />
												)}
											</DropdownMenuItem>
										))}
										<DropdownMenuSeparator />
									</>
								) : null}
								<DropdownMenuItem
									onClick={() => handleGymChange("all")}
									className="flex items-center justify-between cursor-pointer"
								>
									<span>All Equipment</span>
									{selectedGymId === "all" && (
										<Check className="h-4 w-4 text-primary" />
									)}
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					</div>

					{/* Primary Muscles Info */}
					<div className="text-xs text-muted-foreground mb-3">
						Showing exercises that target:{" "}
						{getMuscleGroupNames(currentExercise.primaryMuscleIds).join(", ")}
					</div>

					{/* Exercise List */}
					<InlineFeedback
						message={
							retrying || isLoading
								? "Loading exercises…"
								: isError
									? "Could not load similar exercises."
									: options?.length === 0
										? searchTerm.trim()
											? "No exercises match your search."
											: "No similar exercises are available."
										: undefined
						}
						error={isError && !retrying}
						action={
							(isError || retrying) && (
								<Button
									ref={retryRef}
									type="button"
									variant="outline"
									size="sm"
									className="mt-2"
									aria-disabled={isFetching || retrying}
									onClick={() => void retry()}
								>
									Retry loading exercises
								</Button>
							)
						}
					/>
					{Boolean(options?.length) && (
						<div className="flex-1 min-h-16 max-h-72 overflow-auto rounded-control border p-1.5 grid content-start gap-1">
							{options?.map((option) => {
								const isSelected = selectedExercise?.id === option.id;
								return (
									<Button
										key={option.id}
										type="button"
										variant="ghost"
										aria-pressed={isSelected}
										onClick={() => handleSelect(option)}
										className="h-auto w-full justify-start whitespace-normal text-start p-2 aria-pressed:bg-accent aria-pressed:text-accent-foreground"
									>
										<span className="h-10 w-10 rounded-full overflow-hidden bg-muted flex items-center justify-center shrink-0">
											{option.imageUrl ? (
												<Image
													src={option.imageUrl}
													alt={`${option.name} thumbnail`}
													width={40}
													height={40}
													layout="fixed"
													className="object-cover"
												/>
											) : (
												<Dumbbell className="h-4 w-4 text-muted-foreground" />
											)}
										</span>
										<span className="flex flex-col flex-1">
											<span className="font-medium">{option.name}</span>
											{option.primaryMuscleIds &&
												option.primaryMuscleIds.length > 0 && (
													<span className="text-sm text-muted-foreground">
														{getMuscleGroupNames(option.primaryMuscleIds).join(
															", ",
														)}
													</span>
												)}
										</span>
										{isSelected && (
											<Check className="h-4 w-4 text-primary shrink-0" />
										)}
									</Button>
								);
							})}
						</div>
					)}
					<InlineFeedback message={error} error />
					<InlineFeedback
						message={isPending ? "Replacing exercise…" : undefined}
					/>

					{/* Actions */}
					<div className="flex justify-end gap-2 mt-4">
						<Button variant="ghost" onClick={onClose} disabled={isPending}>
							Cancel
						</Button>
						<Button
							onClick={handleConfirm}
							disabled={!selectedExercise || isPending}
						>
							Replace
						</Button>
					</div>
				</DialogBody>
			</DialogContent>
		</Dialog>
	);
};

export default ReplaceExerciseModal;
