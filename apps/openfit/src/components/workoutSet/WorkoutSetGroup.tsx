import type { DragEndEvent } from "@dnd-kit/core";
import {
	DndContext,
	DragOverlay,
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
import { focusOpener } from "@/lib/focus-opener";
import { resolvePlateUnit } from "@/lib/plate-calculator";
import { toast } from "@/lib/toast";
import type {
	ExerciseLastPerformance,
	Units,
	WorkoutSet,
	WorkoutSetGroup as WorkoutSetGroupData,
} from "@/lib/types";
import { ListView, SetGroupType, SetType } from "@/lib/types";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { inOrderOf } from "@/lib/utils";
import type { WorkoutOwner } from "@/lib/workout-plan";
import { AddSupersetExerciseModal } from "./AddSupersetExerciseModal";
import { BulkEditSetModal } from "./BulkEditSetModal";
import { EditSetCommentModal } from "./EditSetCommentModal";
import {
	distinctGroupExercises,
	formatGroupTitle,
	formatSetSummary,
	type GroupExercise,
} from "./group-title";
import { PlateCalculatorDialog } from "./PlateCalculator";
import { REORDER_ACTIVATION, ReorderGrip } from "./ReorderGrip";
import { useReorderFocus } from "./use-reorder-focus";
import { WorkoutSetRow } from "./WorkoutSetRow";

export const WorkoutSetGroup = ({
	view,
	setGroup,
	isReorderActive,
	units,
	owner,
	position,
	startRestTimer,
	lastPerformance,
	lastPerformanceByExercise,
	nextId,
	onMoveGroup,
	moveGroupUp,
	moveGroupDown,
	placement,
	dragHelpId,
	chooseReturnFocus,
}: {
	view: ListView;
	setGroup: WorkoutSetGroupData;
	isReorderActive: boolean;
	units: Units;
	/** The session or routine day this group is in. */
	owner: WorkoutOwner;
	/** This group's position in its workout, from 0. */
	position: number;
	startRestTimer: (seconds: number) => void;
	lastPerformance?: ExerciseLastPerformance;
	lastPerformanceByExercise?: Record<string, ExerciseLastPerformance>;
	nextId?: string;
	onMoveGroup?: (delta: number) => void;
	moveGroupUp?: boolean;
	moveGroupDown?: boolean;
	/** Routine days: every group's title in order, for the position picker. */
	placement?: {
		positions: { id: string; label: string }[];
		index: number;
		moveTo: (index: number) => void;
	};
	dragHelpId?: string;
	/** Picks where focus goes once this group is deleted. */
	chooseReturnFocus?: () => HTMLElement | null;
}): ReactNode => {
	const activeWorkout = view === ListView.CurrentSession;
	const template = view === ListView.EditTemplate;
	const reducedMotion = useReducedMotion();
	const {
		attributes,
		listeners,
		setNodeRef,
		setActivatorNodeRef,
		transform,
		transition,
		isDragging,
		isOver,
		activeIndex,
		index,
	} = useSortable({
		id: setGroup.id,
		disabled: activeWorkout && !isReorderActive,
		transition: activeWorkout || reducedMotion ? null : undefined,
	});
	const keepMoveFocus = useReorderFocus(index);
	const [, startTransition] = useTransition();
	// Only the order is optimistic: other changes still show while it saves.
	const [sets, optimisticReorderSets] = useOptimistic<WorkoutSet[], string[]>(
		setGroup.sets,
		inOrderOf,
	);
	const [expanded, setExpanded] = useState(activeWorkout);
	const [positionMessage, setPositionMessage] = useState<string>();
	const [selectedExercise, setSelectedExercise] = useState<
		GroupExercise | undefined
	>(undefined);
	const [showBulkEdit, setShowBulkEdit] = useState(false);
	const toolsButton = useRef<HTMLButtonElement>(null);
	const deleteReturnFocus = useRef<HTMLElement | null>(null);
	const openDelete = () => {
		deleteReturnFocus.current = null;
		setShowDelete(true);
	};
	const [showComment, setShowComment] = useState(false);
	const [showDelete, setShowDelete] = useState(false);
	const [showReplace, setShowReplace] = useState(false);
	const [showAddSupersetExercise, setShowAddSupersetExercise] = useState(false);
	const [isAddingSet, setIsAddingSet] = useState(false);
	const createSetMutation = useCreateSet();
	const reorderSetsMutation = useReorderSets();
	const distinctExercises = useMemo(() => distinctGroupExercises(sets), [sets]);
	const [draggingSetId, setDraggingSetId] = useState<string>();
	const primaryExercise = distinctExercises[0];
	// Counted by id: a hidden exercise has no record, but its sets are still in the group.
	const isMultiExercise = new Set(sets.map((set) => set.exerciseId)).size > 1;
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
		// `lastPerformance` is the first set's, which a hidden exercise can own.
		if (exerciseId === setGroup.sets[0]?.exerciseId) {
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
	// A routine grip's tap or keypress opens the position picker instead of dragging.
	const gripMouseSensor = useSensor(MouseSensor, {
		activationConstraint: REORDER_ACTIVATION,
	});
	const gripTouchSensor = useSensor(TouchSensor, {
		activationConstraint: REORDER_ACTIVATION,
	});
	const sensors = useSensors(
		...(template
			? [gripMouseSensor, gripTouchSensor]
			: [mouseSensor, touchSensor, keyboardSensor]),
	);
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
	const handleAdd = () => {
		if (primaryExercise) {
			void handleAddForExercise(primaryExercise.id);
		}
	};
	const handleAddRound = async () => {
		setIsAddingSet(true);
		try {
			await createSetMutation.mutateAsync({
				setGroupId: setGroup.id,
				exerciseIds: distinctExercises.map(({ id }) => id),
			});
			toast.success({ title: "Round added" });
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
		const newIds = arrayMove(setIds, oldIndex, newIndex);
		startTransition(async () => {
			optimisticReorderSets(newIds);
			try {
				await reorderSetsMutation.mutateAsync({
					setGroupId: setGroup.id,
					setIds: newIds,
				});
				if (activeWorkout || template)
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
		setDraggingSetId(undefined);
		if (over) moveSet(String(active.id), setIds.indexOf(String(over.id)));
	};
	// Names a set's exercise where the group title alone does not.
	const getSetExerciseName = (set: WorkoutSet): string | undefined =>
		isMultiExercise ? (set.exercise?.name ?? "Unknown exercise") : undefined;
	const setPositions = sets.map((set) => ({
		id: set.id,
		label: formatSetSummary(set, getSetExerciseName(set)),
	}));
	const draggingSet = setPositions.find(({ id }) => id === draggingSetId);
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
				groupTitle={groupTitle}
				chooseReturnFocus={chooseReturnFocus}
				returnFocusRef={deleteReturnFocus}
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
				className={`w-full ${activeWorkout ? "relative rounded-xl border bg-card" : ""}${template ? " relative bg-card" : ""}${template && isDragging ? " opacity-40 outline-2 outline-dashed outline-primary -outline-offset-2" : ""}${isSuperset ? " border-l-2 border-l-primary" : ""}`}
				ref={activeWorkout || template ? setNodeRef : undefined}
				style={
					activeWorkout && isDragging
						? { transform: CSS.Translate.toString(transform), zIndex: 1 }
						: template
							? { transform: CSS.Translate.toString(transform), transition }
							: undefined
				}
				data-insertion={insertion}
				aria-label={activeWorkout ? groupTitle : undefined}
				role={activeWorkout ? "article" : undefined}
			>
				<div
					ref={activeWorkout || template ? undefined : setNodeRef}
					style={
						activeWorkout || template
							? undefined
							: { transform: CSS.Transform.toString(transform), transition }
					}
					className={`flex items-center justify-between gap-x-1 gap-y-1 px-3 py-2 sm:px-4 ${template ? "" : "flex-wrap"}`}
				>
					{template && placement && (
						<ReorderGrip
							label={groupTitle}
							positions={placement.positions}
							index={placement.index}
							onMove={placement.moveTo}
							listeners={listeners}
							setActivatorNodeRef={setActivatorNodeRef}
							describedBy={dragHelpId}
						/>
					)}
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
						data-group-toggle={setGroup.id}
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
								data-group-title=""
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
									onSelect={() => openDelete()}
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
					{template && (
						<Button
							type="button"
							variant="ghost"
							size="icon"
							aria-label={`Delete ${groupTitle}`}
							className="shrink-0 text-muted-foreground hover:text-destructive"
							onClick={(event) => {
								focusOpener(event);
								openDelete();
							}}
						>
							<Trash2 aria-hidden="true" />
						</Button>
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
								onDragStart={({ active }) =>
									setDraggingSetId(String(active.id))
								}
								onDragCancel={() => setDraggingSetId(undefined)}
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
													origin={{
														owner,
														setGroup,
														groupPosition: position,
														position: rowIndex,
													}}
													startRestTimer={startRestTimer}
													previousSet={previousSet}
													exerciseName={getSetExerciseName(set)}
													next={set.id === nextId}
													round={
														activeWorkout && isSuperset
															? exerciseSetIndex + 1
															: undefined
													}
													isReorderActive={isReorderActive}
													placement={
														template
															? {
																	label: `set ${rowIndex + 1} in ${groupTitle}`,
																	positions: setPositions,
																	index: rowIndex,
																	moveTo: (to) => moveSet(set.id, to),
																	describedBy: dragHelpId,
																}
															: undefined
													}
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
								{template && (
									<DragOverlay dropAnimation={reducedMotion ? null : undefined}>
										{draggingSet && (
											<div className="rounded-control bg-card px-4 py-3 text-sm font-medium shadow-raised ring-2 ring-primary">
												{draggingSet.label}
											</div>
										)}
									</DragOverlay>
								)}
							</DndContext>
						</div>

						<div className="flex items-center justify-between p-3 border-t border-border/50">
							{isMultiExercise && primaryExercise ? (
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
									disabled={isAddingSet}
									className="text-muted-foreground hover:text-foreground"
								>
									<Plus className="h-4 w-4 mr-2" />
									Add Set
								</Button>
							)}
							{activeWorkout && sets[0] && (
								<PlateCalculatorDialog
									defaultUnit={resolvePlateUnit(sets[0].weightUnit.name)}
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
									{!template && (
										<Button
											onClick={(event) => {
												focusOpener(event);
												openDelete();
											}}
											variant="ghost"
											size="icon"
											className="h-8 w-8 text-muted-foreground hover:text-destructive"
											aria-label="Delete exercise"
										>
											<Trash2 className="h-4 w-4" />
										</Button>
									)}
								</div>
							)}
						</div>
					</div>
				</CollapsibleContent>
				{(activeWorkout || template) && (
					<div className="sr-only">
						<InlineFeedback message={positionMessage} />
					</div>
				)}
			</Collapsible>
		</>
	);
};
export default WorkoutSetGroup;
