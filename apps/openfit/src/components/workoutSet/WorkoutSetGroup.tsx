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
	useMemo,
	useOptimistic,
	useRef,
	useState,
	useTransition,
} from "react";
import { ExerciseDetailModal } from "@/components/exercises/ExerciseDetailModal";
import { ReplaceExerciseModal } from "@/components/exercises/ReplaceExerciseModal";
import { DeleteSetGroupModal } from "@/components/routines/DeleteSetGroupModal";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/components/ui/Collapsible";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { useCreateSet, useReorderSets } from "@/hooks";
import { resolvePlateUnit } from "@/lib/plate-calculator";
import { toast } from "@/lib/toast";
import type {
	ExerciseLastPerformance,
	SetGroupWithRelations,
	SetWithRelations,
	Units,
} from "@/lib/types";
import { ListView, SetGroupType, SetType } from "@/lib/types";
import { AddSupersetExerciseModal } from "./AddSupersetExerciseModal";
import { BulkEditSetModal } from "./BulkEditSetModal";
import { EditSetCommentModal } from "./EditSetCommentModal";
import { PlateCalculatorPopover } from "./PlateCalculatorPopover";
import { useReorderFocus } from "./use-reorder-focus";
import { WorkoutSetRow } from "./WorkoutSetRow";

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
	nextId,
	onMoveGroup,
	moveGroupUp,
	moveGroupDown,
}: {
	view: ListView;
	setGroup: SetGroupWithRelations;
	isReorderActive: boolean;
	units: Units;
	startRestTimer: (seconds: number) => void;
	lastPerformance?: ExerciseLastPerformance;
	lastPerformanceByExercise?: Record<string, ExerciseLastPerformance>;
	nextId?: string;
	onMoveGroup?: (delta: number) => void;
	moveGroupUp?: boolean;
	moveGroupDown?: boolean;
}): ReactNode => {
	const activeWorkout = view === ListView.CurrentSession;
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
		isOver,
		activeIndex,
		index,
	} = useSortable({
		id: setGroup.id,
		disabled: activeWorkout && !isReorderActive,
		transition: activeWorkout ? null : undefined,
	});
	const keepMoveFocus = useReorderFocus(index);
	const [, startTransition] = useTransition();
	const [sets, optimisticUpdateSets] = useOptimistic<
		SetWithRelations[],
		SetWithRelations[]
	>(setGroup.sets, (_, newSets) => newSets);
	const [expanded, setExpanded] = useState(activeWorkout);
	const [positionMessage, setPositionMessage] = useState<string>();
	const [selectedExercise, setSelectedExercise] = useState<
		GroupExercise | undefined
	>(undefined);
	const [showBulkEdit, setShowBulkEdit] = useState(false);
	const toolsButton = useRef<HTMLButtonElement>(null);
	const [showComment, setShowComment] = useState(false);
	const [showDelete, setShowDelete] = useState(false);
	const [showReplace, setShowReplace] = useState(false);
	const [showAddSupersetExercise, setShowAddSupersetExercise] = useState(false);
	const [isAddingSet, setIsAddingSet] = useState(false);
	const createSetMutation = useCreateSet();
	const reorderSetsMutation = useReorderSets();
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
	const moveSet = (id: string, newIndex: number) => {
		if (reorderSetsMutation.isPending) return;
		const oldIndex = setIds.indexOf(id);
		if (
			oldIndex < 0 ||
			newIndex < 0 ||
			newIndex >= sets.length ||
			oldIndex === newIndex
		)
			return;
		const newSets = arrayMove(sets, oldIndex, newIndex);
		startTransition(async () => {
			optimisticUpdateSets(newSets);
			try {
				await reorderSetsMutation.mutateAsync({
					setGroupId: setGroup.id,
					setIds: newSets.map(({ id }) => id),
				});
				if (activeWorkout)
					setPositionMessage(
						`Set moved to position ${newIndex + 1} of ${sets.length} in ${groupTitle}.`,
					);
			} catch (error) {
				toast.error({
					title: "Failed to reorder sets",
					description: error instanceof Error ? error.message : undefined,
				});
			}
		});
	};
	const handleSort = ({ active, over }: DragEndEvent) => {
		if (over) moveSet(String(active.id), setIds.indexOf(String(over.id)));
	};
	const handle = (
		<Button
			variant="ghost"
			size="icon"
			className="touch-none text-muted-foreground"
			{...attributes}
			{...listeners}
			aria-label={activeWorkout ? `Drag to reorder ${groupTitle}` : undefined}
		>
			<GripVertical className="h-4 w-4" />
		</Button>
	);
	const insertion =
		activeWorkout && isOver && !isDragging && activeIndex !== index
			? activeIndex > index
				? "top"
				: "bottom"
			: undefined;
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
				groupTitle={groupTitle}
				returnFocusRef={activeWorkout ? toolsButton : undefined}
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
				open={(activeWorkout || !isReorderActive) && expanded}
				className={`w-full ${activeWorkout ? "relative rounded-xl border bg-card" : ""}${isSuperset ? " border-l-2 border-l-primary" : ""}`}
				ref={activeWorkout ? setNodeRef : undefined}
				style={
					activeWorkout && isDragging
						? { transform: CSS.Translate.toString(transform), zIndex: 1 }
						: undefined
				}
				data-insertion={insertion}
				aria-label={activeWorkout ? groupTitle : undefined}
				role={activeWorkout ? "article" : undefined}
			>
				<div
					ref={activeWorkout ? undefined : setNodeRef}
					style={
						activeWorkout
							? undefined
							: { transform: CSS.Transform.toString(transform), transition }
					}
					className="flex flex-wrap items-center justify-between gap-x-1 gap-y-1 px-3 py-2 sm:px-4"
				>
					{isReorderActive && (
						<div className="flex items-center gap-1">
							{handle}
							{activeWorkout && (
								<>
									<Button
										size="sm"
										variant="ghost"
										aria-disabled={!moveGroupUp}
										aria-label={`Move ${groupTitle} up`}
										onClick={(event) => {
											if (moveGroupUp) {
												keepMoveFocus(event.currentTarget);
												onMoveGroup?.(-1);
											}
										}}
									>
										↑
									</Button>
									<Button
										size="sm"
										variant="ghost"
										aria-disabled={!moveGroupDown}
										aria-label={`Move ${groupTitle} down`}
										onClick={(event) => {
											if (moveGroupDown) {
												keepMoveFocus(event.currentTarget);
												onMoveGroup?.(1);
											}
										}}
									>
										↓
									</Button>
								</>
							)}
						</div>
					)}
					<CollapsibleTrigger
						onClick={() => setExpanded(!expanded)}
						className="tempo-focus tempo-touch-target flex items-center gap-2 flex-1 min-w-0 rounded-control text-left"
					>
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
								className={`font-medium text-sm wrap-break-word ${
									isCompleted && !activeWorkout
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
									{activeWorkout
										? `${sets.filter((set) => set.completed).length}/${sets.length} logged`
										: `${sets.length} ${sets.length === 1 ? "set" : "sets"}`}
								</span>
								{!activeWorkout && isCompleted && (
									<span className="px-1.5 py-0.5 rounded bg-green-500/10 text-green-600 text-[10px] font-medium">
										Done
									</span>
								)}
							</div>
						</div>
						{activeWorkout && (
							<ChevronDown
								aria-hidden="true"
								className={`size-4 shrink-0 ${expanded ? "rotate-180" : ""}`}
							/>
						)}
					</CollapsibleTrigger>

					{activeWorkout && !isReorderActive && (
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button
									ref={toolsButton}
									size="sm"
									variant="ghost"
									aria-label={`Tools for ${groupTitle}`}
								>
									Tools
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end">
								<DropdownMenuItem onSelect={() => setShowBulkEdit(true)}>
									Bulk edit sets
								</DropdownMenuItem>
								<DropdownMenuItem onSelect={() => setShowComment(true)}>
									Add comment
								</DropdownMenuItem>
								<DropdownMenuItem
									onSelect={() => setShowAddSupersetExercise(true)}
								>
									Add exercise to superset
								</DropdownMenuItem>
								{!isMultiExercise && primaryExercise && (
									<DropdownMenuItem onSelect={() => setShowReplace(true)}>
										Replace with similar exercise
									</DropdownMenuItem>
								)}
								{distinctExercises.map((exercise) => (
									<DropdownMenuItem
										key={exercise.id}
										onSelect={() => setSelectedExercise(exercise)}
									>
										View {exercise.name} details
									</DropdownMenuItem>
								))}
								<DropdownMenuSeparator />
								<DropdownMenuItem
									onSelect={() => setShowDelete(true)}
									className="text-destructive"
								>
									Delete exercise
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					)}
					{!activeWorkout && !isReorderActive && primaryExercise && (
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

				<CollapsibleContent
					forceMount={activeWorkout || undefined}
					className={
						activeWorkout
							? "data-[state=closed]:hidden data-[state=open]:animate-none"
							: undefined
					}
				>
					<div
						hidden={activeWorkout && !expanded}
						className={activeWorkout ? "border-t" : "bg-muted/20"}
					>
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
							<DndContext
								id={`sets-${setGroup.id}`}
								onDragEnd={handleSort}
								sensors={sensors}
							>
								<SortableContext
									items={setIds}
									strategy={verticalListSortingStrategy}
								>
									{setsWithNumber.map(
										({ set, setNum, exerciseSetIndex }, rowIndex) => {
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
													next={set.id === nextId}
													round={
														activeWorkout && isSuperset
															? exerciseSetIndex + 1
															: undefined
													}
													isReorderActive={isReorderActive}
													moveUp={rowIndex > 0}
													moveDown={rowIndex + 1 < sets.length}
													onMove={(delta) => moveSet(set.id, rowIndex + delta)}
													onExerciseInfoClick={
														rowExercise
															? () => setSelectedExercise(rowExercise)
															: undefined
													}
												/>
											);
										},
									)}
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
							{activeWorkout && sets[0] && (
								<PlateCalculatorPopover
									defaultUnit={resolvePlateUnit(sets[0].weightUnit?.name)}
									defaultTargetWeight={sets[0].weight}
								/>
							)}
							{!activeWorkout && (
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
							)}
						</div>
					</div>
				</CollapsibleContent>
				{activeWorkout && (
					<div className="sr-only">
						<InlineFeedback message={positionMessage} />
					</div>
				)}
			</Collapsible>
		</>
	);
};
export default WorkoutSetGroup;
