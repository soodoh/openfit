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
	useExercise,
	useGym,
	useReplaceExercise,
	useSimilarExercises,
} from "@/hooks";
import { useDefaultGym } from "@/hooks/use-default-gym";
import { useGymList } from "@/hooks/use-gym-list";
import { hasFailedWithoutData, useInlineRetry } from "@/hooks/use-inline-retry";
import type { ExerciseSummary } from "@/lib/contracts/exercise";
import { useExerciseLookups } from "@/lib/use-exercise-lookups";
import { cn } from "@/lib/utils";
import { ExerciseImage } from "./ExerciseImage";
import { GymListFeedback } from "./GymEquipmentFeedback";

export const ReplaceExerciseModal = ({
	open,
	onClose,
	currentExercise,
	setGroupId,
}: {
	open: boolean;
	onClose: () => void;
	currentExercise: { id: string; name: string };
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
		ExerciseSummary | undefined
	>(undefined);
	const [isPending, setIsPending] = useState(false);
	const { getMuscleGroupNames } = useExerciseLookups();
	const replaceExerciseMutation = useReplaceExercise();
	const defaultGym = useDefaultGym(selectedGymId, searchRef);
	const { awaitingDefaultGym, gymId: effectiveGymId } = defaultGym;
	const gymList = useGymList({
		gymId: effectiveGymId,
		chosenGymId: selectedGymId,
		awaitingDefaultGym,
		focusRef: searchRef,
	});
	const userGyms = gymList.gyms;
	const filterGymId = effectiveGymId === "all" ? undefined : effectiveGymId;
	const filterGym = useGym(filterGymId, { enabled: open });
	const equipmentIds = filterGymId ? filterGym.data?.equipmentIds : undefined;
	// Without the gym's equipment the list would be unfiltered
	const awaitingEquipment = Boolean(filterGymId) && !equipmentIds;
	const awaitingFilter = awaitingDefaultGym || awaitingEquipment;
	// A selection only holds for the filter it was made under
	const filterKey = JSON.stringify([filterGymId, equipmentIds]);
	const [selectionFilterKey, setSelectionFilterKey] = useState(filterKey);
	if (selectionFilterKey !== filterKey) {
		setSelectionFilterKey(filterKey);
		setSelectedExercise(undefined);
	}
	// Reset state when modal opens
	useEffect(() => {
		if (open) {
			setError(undefined);
			setSearchTerm("");
			setSelectedExercise(undefined);
			setSelectedGymId(undefined);
		}
	}, [open]);
	// A set's exercise doesn't say which muscles it works, so load its detail
	const detail = useExercise(currentExercise.id, { enabled: open });
	const primaryMuscleIds = detail.data?.primaryMuscleIds;
	// Search for similar exercises (same primary muscles, filtered by equipment)
	const similar = useSimilarExercises(
		awaitingFilter ? undefined : primaryMuscleIds,
		{
			search: searchTerm || undefined,
			equipmentIds,
			excludeExerciseId: currentExercise.id,
		},
	);
	const options = similar.data;
	// A missing exercise loads successfully, with no data
	const detailFailed =
		hasFailedWithoutData(detail) || (!detail.data && detail.isSuccess);
	const gymFailed = awaitingEquipment && hasFailedWithoutData(filterGym);
	// A list that loaded before can fail too, and keeps its options
	const listFailed = similar.isError || hasFailedWithoutData(similar);
	const hasFailed =
		detailFailed || defaultGym.failed || gymFailed || listFailed;
	const detailRetry = useInlineRetry({
		failed: detailFailed,
		ready: detail.data !== undefined,
		isFetching: detail.isFetching,
		refetch: async () => {
			const { data } = await detail.refetch();
			return { isSuccess: data !== undefined };
		},
		focusRef: searchRef,
		sharedRetryNeeded: defaultGym.failed || gymFailed,
	});
	const gymRetry = useInlineRetry({
		failed: gymFailed,
		// Choosing All Equipment leaves no gym to wait for
		ready: !awaitingEquipment,
		isFetching: filterGym.isFetching,
		refetch: filterGym.refetch,
		focusRef: searchRef,
		resetKey: filterGymId,
	});
	const listRetry = useInlineRetry({
		failed: listFailed,
		ready: !listFailed && options !== undefined,
		isFetching: similar.isFetching,
		refetch: similar.refetch,
		focusRef: searchRef,
		resetKey: JSON.stringify([filterKey, searchTerm]),
	});
	// Pending also covers a query paused offline. The list's query stays pending
	// while there are no muscles to search for, so only wait on it when there are
	const isLoading =
		!hasFailed &&
		(detail.isPending ||
			awaitingFilter ||
			(Boolean(primaryMuscleIds?.length) && similar.isPending));
	// The list can only be retried once the muscles, default gym and equipment it
	// depends on have loaded
	const recovery =
		detailFailed || detailRetry.retrying
			? {
					...detailRetry,
					isFetching: detail.isFetching,
					error: "Could not load similar exercises.",
					label: "Retry loading exercises",
				}
			: defaultGym.failed || defaultGym.retrying
				? {
						...defaultGym,
						error: "Could not load your default gym.",
						label: "Retry loading default gym",
					}
				: gymFailed || gymRetry.retrying
					? {
							...gymRetry,
							isFetching: filterGym.isFetching,
							error: "Could not load the gym's equipment.",
							label: "Retry loading equipment",
						}
					: {
							...listRetry,
							isFetching: similar.isFetching,
							error: "Could not load similar exercises.",
							label: "Retry loading exercises",
						};
	const handleSelect = (exercise: ExerciseSummary) => {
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
									<span>{gymList.label}</span>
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
												{effectiveGymId === gym.id && (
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
									{effectiveGymId === "all" && (
										<Check className="h-4 w-4 text-primary" />
									)}
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					</div>

					<div className={cn((gymList.failed || gymList.retrying) && "mb-3")}>
						<GymListFeedback list={gymList} />
					</div>

					{/* Primary Muscles Info */}
					{Boolean(primaryMuscleIds?.length) && (
						<div className="text-xs text-muted-foreground mb-3">
							Showing exercises that target:{" "}
							{getMuscleGroupNames(primaryMuscleIds).join(", ")}
						</div>
					)}

					{/* Exercise List */}
					<InlineFeedback
						message={
							recovery.retrying || isLoading
								? "Loading exercises…"
								: hasFailed
									? recovery.error
									: options?.length === 0 && searchTerm.trim()
										? "No exercises match your search."
										: options?.length === 0 || primaryMuscleIds?.length === 0
											? "No similar exercises are available."
											: undefined
						}
						error={hasFailed && !recovery.retrying}
						action={
							(hasFailed || recovery.retrying) && (
								<Button
									ref={recovery.retryRef}
									type="button"
									variant="outline"
									size="sm"
									className="mt-2"
									aria-disabled={recovery.isFetching || recovery.retrying}
									onClick={() => void recovery.retry()}
								>
									{recovery.label}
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
											<ExerciseImage
												src={option.imageUrl}
												alt={`${option.name} thumbnail`}
												width={40}
												height={40}
												layout="fixed"
												className="object-cover"
												fallback={
													<Dumbbell className="h-4 w-4 text-muted-foreground" />
												}
											/>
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
