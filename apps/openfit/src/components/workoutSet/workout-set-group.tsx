import type { DragEndEvent } from "@dnd-kit/core";
import {
	DndContext,
	KeyboardSensor,
	MouseSensor,
	TouchSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	arrayMove,
	SortableContext,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import dayjs from "dayjs";
import {
	AlertCircle,
	ChevronDown,
	Edit,
	GripVertical,
	History,
	Image as ImageIcon,
	Info,
	Layers,
	MessageSquare,
	Plus,
	RefreshCw,
	Trash2,
} from "lucide-react";
import {
	type ReactNode,
	useEffect,
	useMemo,
	useOptimistic,
	useState,
	useTransition,
} from "react";
import { ExerciseDetailModal } from "@/components/exercises/exercise-detail-modal";
import { ReplaceExerciseModal } from "@/components/exercises/replace-exercise-modal";
import { DeleteSetGroupModal } from "@/components/routines/delete-set-group-modal";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCreateSet, useReorderSets } from "@/hooks";
import { toast } from "@/lib/toast";
import type {
	ExerciseLastPerformance,
	SetGroupWithRelations,
	SetWithRelations,
	Units,
} from "@/lib/types";
import { ListView, SetGroupType, SetType } from "@/lib/types";
import { AddSupersetExerciseModal } from "./add-superset-exercise-modal";
import { BulkEditSetModal } from "./bulk-edit-set-modal";
import { EditSetCommentModal } from "./edit-set-comment-modal";
import { WorkoutSetRow } from "./workout-set-row";

type GroupExercise = {
	id: string;
	name: string;
	imageUrl: string | null | undefined;
};

function formatGroupTitle(exercises: GroupExercise[]): string {
	if (exercises.length === 0) {
		return "Unknown exercise";
	}
	if (exercises.length === 1) {
		return exercises[0].name;
	}
	if (exercises.length === 2) {
		return `${exercises[0].name} + ${exercises[1].name}`;
	}
	return `${exercises[0].name} + ${exercises[1].name} + ${exercises.length - 2} more`;
}

export const WorkoutSetGroup = ({
	view,
	setGroup,
	isReorderActive,
	units,
	startRestTimer,
	lastPerformance,
	lastPerformanceByExercise,
}: {
	view: ListView;
	setGroup: SetGroupWithRelations;
	isReorderActive: boolean;
	units: Units;
	startRestTimer: (seconds: number) => void;
	lastPerformance?: ExerciseLastPerformance;
	lastPerformanceByExercise?: Record<string, ExerciseLastPerformance>;
}): ReactNode => {
	const { attributes, listeners, setNodeRef, transform, transition } =
		useSortable({ id: setGroup.id });
	const [, startTransition] = useTransition();
	const [sets, optimisticUpdateSets] = useOptimistic<
		SetWithRelations[],
		SetWithRelations[]
	>(setGroup.sets, (_, newSets) => newSets);
	const [expanded, setExpanded] = useState(
		view === ListView.CurrentSession && sets.some((set) => !set.completed),
	);
	const [selectedExercise, setSelectedExercise] = useState<
		GroupExercise | undefined
	>(undefined);
	const [showBulkEdit, setShowBulkEdit] = useState(false);
	const [showComment, setShowComment] = useState(false);
	const [showDelete, setShowDelete] = useState(false);
	const [showReplace, setShowReplace] = useState(false);
	const [showAddSupersetExercise, setShowAddSupersetExercise] = useState(false);
	const [isAddingSet, setIsAddingSet] = useState(false);
	const createSetMutation = useCreateSet();
	const reorderSetsMutation = useReorderSets();
	// Auto-close when all sets become completed in the active session view
	const allSetsCompleted =
		view === ListView.CurrentSession && sets.every((set) => set.completed);
	useEffect(() => {
		if (allSetsCompleted) {
			setExpanded(false);
		}
	}, [allSetsCompleted]);
	const distinctExercises = useMemo(() => {
		const seen = new Set<string>();
		const ordered: GroupExercise[] = [];
		for (const set of sets) {
			if (set.exercise && !seen.has(set.exercise.id)) {
				seen.add(set.exercise.id);
				ordered.push(set.exercise);
			}
		}
		return ordered;
	}, [sets]);
	const primaryExercise = distinctExercises[0];
	const isMultiExercise = distinctExercises.length > 1;
	const isSuperset = setGroup.type === SetGroupType.SUPERSET || isMultiExercise;
	const groupTitle = formatGroupTitle(distinctExercises);
	const setIds = useMemo(() => sets.map((s) => s.id), [sets]);
	const setsWithNumber = useMemo(() => {
		const normalCountsByExercise = new Map<string, number>();
		const indexByExercise = new Map<string, number>();
		let normalSetCount = 0;
		return sets.map((set) => {
			const exerciseSetIndex = indexByExercise.get(set.exerciseId) ?? 0;
			indexByExercise.set(set.exerciseId, exerciseSetIndex + 1);
			if (isMultiExercise) {
				let exerciseNormalCount =
					normalCountsByExercise.get(set.exerciseId) ?? 0;
				if (set.type === SetType.NORMAL) {
					exerciseNormalCount += 1;
					normalCountsByExercise.set(set.exerciseId, exerciseNormalCount);
				}
				return {
					set,
					setNum: exerciseNormalCount,
					exerciseSetIndex,
				};
			}
			if (set.type === SetType.NORMAL) {
				normalSetCount += 1;
			}
			return {
				set,
				setNum: normalSetCount,
				exerciseSetIndex,
			};
		});
	}, [isMultiExercise, sets]);
	const getLastPerformanceForExercise = (
		exerciseId: string,
	): ExerciseLastPerformance | undefined => {
		const byExercise = lastPerformanceByExercise?.[exerciseId];
		if (byExercise) {
			return byExercise;
		}
		if (exerciseId === primaryExercise?.id) {
			return lastPerformance;
		}
		return undefined;
	};
	const primaryLastPerformance = primaryExercise
		? getLastPerformanceForExercise(primaryExercise.id)
		: lastPerformance;
	const multiExerciseLastPerformance = useMemo(() => {
		if (!isMultiExercise) {
			return [];
		}
		const entries: Array<{
			exercise: GroupExercise;
			performance: ExerciseLastPerformance;
		}> = [];
		for (const groupExercise of distinctExercises) {
			const performance = lastPerformanceByExercise?.[groupExercise.id];
			if (performance && performance.sets.length > 0) {
				entries.push({ exercise: groupExercise, performance });
			}
		}
		return entries;
	}, [distinctExercises, isMultiExercise, lastPerformanceByExercise]);
	const mouseSensor = useSensor(MouseSensor);
	const touchSensor = useSensor(TouchSensor);
	const keyboardSensor = useSensor(KeyboardSensor);
	const sensors = useSensors(mouseSensor, touchSensor, keyboardSensor);
	const handleAdd = async () => {
		if (!primaryExercise) {
			return;
		}
		await createSetMutation.mutateAsync({
			setGroupId: setGroup.id,
			exerciseId: primaryExercise.id,
		});
	};
	const handleAddForExercise = async (exerciseId: string) => {
		setIsAddingSet(true);
		try {
			await createSetMutation.mutateAsync({
				setGroupId: setGroup.id,
				exerciseId,
			});
		} catch (error) {
			toast.error({
				title: "Failed to add set",
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			setIsAddingSet(false);
		}
	};
	const handleAddRound = async () => {
		setIsAddingSet(true);
		try {
			for (const groupExercise of distinctExercises) {
				await createSetMutation.mutateAsync({
					setGroupId: setGroup.id,
					exerciseId: groupExercise.id,
				});
			}
		} catch (error) {
			toast.error({
				title: "Failed to add round",
				description: error instanceof Error ? error.message : undefined,
			});
		} finally {
			setIsAddingSet(false);
		}
	};
	const handleSort = (event: DragEndEvent) => {
		const dragId = event.active.id as string;
		const overId = event.over?.id as string;
		if (!overId || dragId === overId) {
			return;
		}
		const oldIndex = sets.findIndex((set) => set.id === dragId);
		const newIndex = sets.findIndex((set) => set.id === overId);
		const newSets = arrayMove(sets, oldIndex, newIndex);
		startTransition(async () => {
			optimisticUpdateSets(newSets);
			try {
				await reorderSetsMutation.mutateAsync({
					setGroupId: setGroup.id,
					setIds: newSets.map(({ id }) => id),
				});
			} catch (error) {
				toast.error({
					title: "Failed to reorder sets",
					description: error instanceof Error ? error.message : undefined,
				});
			}
		});
	};
	const isCompleted = setGroup.sets.every((set) => set.completed);
	return (
		<>
			{selectedExercise && (
				<ExerciseDetailModal
					exercise={selectedExercise}
					open={Boolean(selectedExercise)}
					onClose={() => setSelectedExercise(undefined)}
				/>
			)}
			<BulkEditSetModal
				open={showBulkEdit}
				onClose={() => setShowBulkEdit(false)}
				setGroup={setGroup}
				units={units}
			/>
			<EditSetCommentModal
				open={showComment}
				onClose={() => setShowComment(false)}
				setGroup={setGroup}
			/>
			<DeleteSetGroupModal
				open={showDelete}
				onClose={() => setShowDelete(false)}
				setGroup={setGroup}
			/>
			<AddSupersetExerciseModal
				open={showAddSupersetExercise}
				onClose={() => setShowAddSupersetExercise(false)}
				setGroup={setGroup}
			/>
			{!isMultiExercise && primaryExercise && (
				<ReplaceExerciseModal
					open={showReplace}
					onClose={() => setShowReplace(false)}
					currentExercise={primaryExercise}
					setGroupId={setGroup.id}
				/>
			)}
			<Collapsible
				open={!isReorderActive && expanded}
				className={`w-full${isSuperset ? " border-l-2 border-l-primary" : ""}`}
			>
				<div
					ref={setNodeRef}
					style={{ transform: CSS.Transform.toString(transform), transition }}
					className="flex items-center justify-between p-4 hover:bg-muted/30 transition-colors"
				>
					<CollapsibleTrigger
						onClick={() => setExpanded(!expanded)}
						className="flex items-center gap-3 flex-1 min-w-0 text-left"
					>
						{isReorderActive && (
							<Button
								variant="ghost"
								size="icon"
								className="touch-manipulation h-8 w-8 text-muted-foreground hover:text-foreground"
								{...attributes}
								{...listeners}
							>
								<GripVertical className="h-4 w-4" />
							</Button>
						)}

						<div className="relative shrink-0">
							<Avatar className="h-10 w-10 rounded-lg">
								{primaryExercise ? (
									<>
										<AvatarImage
											src={primaryExercise.imageUrl ?? undefined}
											alt={primaryExercise.name}
											className="rounded-lg object-cover"
										/>
										<AvatarFallback className="rounded-lg bg-muted">
											<ImageIcon className="h-4 w-4 text-muted-foreground" />
										</AvatarFallback>
									</>
								) : (
									<AvatarFallback className="rounded-lg bg-destructive/10">
										<AlertCircle className="h-4 w-4 text-destructive" />
									</AvatarFallback>
								)}
							</Avatar>
							{isMultiExercise && (
								<span
									aria-hidden="true"
									className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs ring-2 ring-card"
								>
									<Layers className="h-2.5 w-2.5" />
								</span>
							)}
						</div>

						<div className="flex-1 min-w-0">
							<div
								className={`font-medium text-sm truncate ${
									isCompleted
										? "line-through text-muted-foreground"
										: "text-foreground"
								}`}
							>
								{groupTitle}
							</div>
							<div className="flex items-center gap-2 text-xs text-muted-foreground flex-wrap">
								{isSuperset && (
									<span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-medium">
										<Layers className="h-2.5 w-2.5" />
										Superset
									</span>
								)}
								<span>
									{sets.length} {sets.length === 1 ? "set" : "sets"}
								</span>
								{isCompleted && (
									<span className="px-1.5 py-0.5 rounded bg-green-500/10 text-green-600 text-[10px] font-medium">
										Done
									</span>
								)}
							</div>
						</div>
					</CollapsibleTrigger>

					{!isReorderActive && primaryExercise && (
						<div className="flex items-center gap-1">
							{!isMultiExercise && (
								<Button
									type="button"
									variant="ghost"
									size="icon"
									aria-label="Replace with similar exercise"
									className="h-8 w-8 text-muted-foreground hover:text-foreground"
									onClick={() => setShowReplace(true)}
								>
									<RefreshCw className="h-4 w-4" />
								</Button>
							)}
							{isMultiExercise ? (
								<DropdownMenu>
									<DropdownMenuTrigger asChild>
										<Button
											type="button"
											variant="ghost"
											size="icon"
											aria-label="View exercise details"
											className="h-8 w-8 text-muted-foreground hover:text-foreground"
										>
											<Info className="h-4 w-4" />
										</Button>
									</DropdownMenuTrigger>
									<DropdownMenuContent align="end">
										{distinctExercises.map((groupExercise) => (
											<DropdownMenuItem
												key={groupExercise.id}
												onClick={() => setSelectedExercise(groupExercise)}
											>
												<Info className="h-4 w-4 mr-2" />
												{groupExercise.name}
											</DropdownMenuItem>
										))}
									</DropdownMenuContent>
								</DropdownMenu>
							) : (
								<Button
									type="button"
									variant="ghost"
									size="icon"
									aria-label="View exercise details"
									className="h-8 w-8 text-muted-foreground hover:text-foreground"
									onClick={() => setSelectedExercise(primaryExercise)}
								>
									<Info className="h-4 w-4" />
								</Button>
							)}
						</div>
					)}
				</div>

				<CollapsibleContent>
					<div className="bg-muted/20">
						{view === ListView.CurrentSession &&
							!isMultiExercise &&
							primaryLastPerformance &&
							primaryLastPerformance.sets.length > 0 && (
								<div className="px-4 py-2 text-xs text-muted-foreground border-b border-border/50 bg-muted/25 flex items-center gap-1.5">
									<History className="h-3.5 w-3.5 shrink-0 text-muted-foreground/80" />
									<span>
										Last performed{" "}
										{dayjs(primaryLastPerformance.date).format("MMM D")} ·{" "}
										{primaryLastPerformance.sets.length}{" "}
										{primaryLastPerformance.sets.length === 1 ? "set" : "sets"}
									</span>
								</div>
							)}
						{view === ListView.CurrentSession &&
							isMultiExercise &&
							multiExerciseLastPerformance.length > 0 && (
								<div className="px-4 py-2 text-xs text-muted-foreground border-b border-border/50 bg-muted/25 flex items-start gap-1.5">
									<History className="h-3.5 w-3.5 shrink-0 mt-0.5 text-muted-foreground/80" />
									<div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
										{multiExerciseLastPerformance.map(
											({ exercise: groupExercise, performance }) => (
												<span key={groupExercise.id}>
													<span className="font-medium text-foreground/80">
														{groupExercise.name}:
													</span>{" "}
													{dayjs(performance.date).format("MMM D")} ·{" "}
													{performance.sets.length}{" "}
													{performance.sets.length === 1 ? "set" : "sets"}
												</span>
											),
										)}
									</div>
								</div>
							)}
						{setGroup.comment && (
							<div className="px-4 py-3 text-sm text-muted-foreground border-b border-border/50 bg-muted/30">
								<span className="font-medium text-foreground/80">Note:</span>{" "}
								{setGroup.comment}
							</div>
						)}

						<div className="divide-y divide-border/50">
							<DndContext id="sets" onDragEnd={handleSort} sensors={sensors}>
								<SortableContext
									items={setIds}
									strategy={verticalListSortingStrategy}
								>
									{setsWithNumber.map(({ set, setNum, exerciseSetIndex }) => {
										const exerciseLastPerf =
											view === ListView.CurrentSession
												? getLastPerformanceForExercise(set.exerciseId)
												: undefined;
										const previousSet =
											exerciseLastPerf?.sets[exerciseSetIndex];
										const rowExercise = isMultiExercise
											? set.exercise
											: undefined;
										return (
											<WorkoutSetRow
												key={`set-row-${set.id}`}
												view={view}
												set={set}
												setNum={setNum}
												units={units}
												startRestTimer={startRestTimer}
												previousSet={previousSet}
												exerciseName={rowExercise?.name}
												onExerciseInfoClick={
													rowExercise
														? () => setSelectedExercise(rowExercise)
														: undefined
												}
											/>
										);
									})}
								</SortableContext>
							</DndContext>
						</div>

						<div className="flex items-center justify-between p-3 border-t border-border/50">
							{isMultiExercise ? (
								<DropdownMenu>
									<DropdownMenuTrigger asChild>
										<Button
											variant="ghost"
											size="sm"
											disabled={isAddingSet}
											className="text-muted-foreground hover:text-foreground"
										>
											<Plus className="h-4 w-4 mr-2" />
											Add Set
											<ChevronDown className="h-3.5 w-3.5 ml-1" />
										</Button>
									</DropdownMenuTrigger>
									<DropdownMenuContent align="start">
										<DropdownMenuItem
											onClick={() => {
												void handleAddRound();
											}}
										>
											<Layers className="h-4 w-4 mr-2" />
											Add round (1 set each)
										</DropdownMenuItem>
										<DropdownMenuSeparator />
										{distinctExercises.map((groupExercise) => (
											<DropdownMenuItem
												key={groupExercise.id}
												onClick={() => {
													void handleAddForExercise(groupExercise.id);
												}}
											>
												<Plus className="h-4 w-4 mr-2" />
												Add set: {groupExercise.name}
											</DropdownMenuItem>
										))}
									</DropdownMenuContent>
								</DropdownMenu>
							) : (
								<Button
									onClick={handleAdd}
									variant="ghost"
									size="sm"
									className="text-muted-foreground hover:text-foreground"
								>
									<Plus className="h-4 w-4 mr-2" />
									Add Set
								</Button>
							)}
							<div className="flex items-center gap-1">
								<Button
									onClick={() => setShowAddSupersetExercise(true)}
									variant="ghost"
									size="icon"
									className="h-8 w-8 text-muted-foreground hover:text-foreground"
									aria-label="Add exercise to superset"
								>
									<Layers className="h-4 w-4" />
								</Button>
								<Button
									onClick={() => setShowBulkEdit(true)}
									variant="ghost"
									size="icon"
									className="h-8 w-8 text-muted-foreground hover:text-foreground"
									aria-label="Bulk edit sets"
								>
									<Edit className="h-4 w-4" />
								</Button>
								<Button
									onClick={() => setShowComment(true)}
									variant="ghost"
									size="icon"
									className="h-8 w-8 text-muted-foreground hover:text-foreground"
									aria-label="Add comment"
								>
									<MessageSquare className="h-4 w-4" />
								</Button>
								<Button
									onClick={() => setShowDelete(true)}
									variant="ghost"
									size="icon"
									className="h-8 w-8 text-muted-foreground hover:text-destructive"
									aria-label="Delete exercise"
								>
									<Trash2 className="h-4 w-4" />
								</Button>
							</div>
						</div>
					</div>
				</CollapsibleContent>
			</Collapsible>
		</>
	);
};
export default WorkoutSetGroup;
