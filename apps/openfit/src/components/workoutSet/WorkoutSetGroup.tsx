import { DndContext, DragOverlay } from "@dnd-kit/core";
import {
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
import { type ReactNode, useMemo, useRef, useState } from "react";
import { ExerciseDetailModal } from "@/components/exercises/ExerciseDetailModal";
import { ExerciseImage } from "@/components/exercises/ExerciseImage";
import { ReplaceExerciseModal } from "@/components/exercises/ReplaceExerciseModal";
import { DeleteSetGroupModal } from "@/components/routines/DeleteSetGroupModal";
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
	LastPerformanceResponse,
	Units,
	WorkoutSetGroup as WorkoutSetGroupData,
} from "@/lib/types";
import { ListView } from "@/lib/types";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import type { WorkoutOwner } from "@/lib/workout-plan";
import { AddSupersetExerciseModal } from "./AddSupersetExerciseModal";
import { BulkEditSetModal } from "./BulkEditSetModal";
import { EditSetCommentModal } from "./EditSetCommentModal";
import { PlateCalculatorDialog } from "./PlateCalculator";
import { ReorderGrip } from "./ReorderGrip";
import {
	describeSetGroup,
	formatSetSummary,
	type GroupExercise,
} from "./set-group-model";
import { useReorderFocus } from "./use-reorder-focus";
import { useReorderableList } from "./use-reorderable-list";
import { WorkoutSetRow } from "./WorkoutSetRow";

/**
 * The picture in a group's avatar. Not an `Avatar`, whose image can't load
 * lazily.
 */
function AvatarPicture({ exercise }: { exercise: GroupExercise }): ReactNode {
	const { name, imageUrl, builtIn } = exercise;
	const [settledUrl, setSettledUrl] = useState<string>();
	const settle = () => setSettledUrl(imageUrl ?? undefined);
	const icon = (
		<span className="flex size-full items-center justify-center rounded-lg bg-muted">
			<ImageIcon className="h-4 w-4 text-muted-foreground" />
		</span>
	);
	return (
		<>
			{/* A catalog illustration loads on the well instead */}
			{!builtIn && imageUrl && settledUrl !== imageUrl && (
				<span className="absolute inset-0">{icon}</span>
			)}
			<ExerciseImage
				src={imageUrl}
				builtIn={builtIn}
				alt={name}
				width={40}
				height={40}
				layout="fixed"
				className="relative rounded-lg object-cover"
				fallback={icon}
				onLoad={settle}
				onImageError={settle}
			/>
		</>
	);
}

export const WorkoutSetGroup = ({
	view,
	setGroup,
	isReorderActive,
	units,
	owner,
	position,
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
	/** Each exercise's last performance, shown in the active workout only. */
	lastPerformanceByExercise?: LastPerformanceResponse;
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
	const reorderSetsMutation = useReorderSets();
	const {
		items: sets,
		ids: setIds,
		move: moveSet,
		draggingId: draggingSetId,
		positionMessage,
		dragProps,
	} = useReorderableList({
		items: setGroup.sets,
		save: (ids) =>
			reorderSetsMutation.mutateAsync({
				setGroupId: setGroup.id,
				setIds: ids,
			}),
		describePosition: (_set, position, total) =>
			`Set moved to position ${position} of ${total} in ${describeSetGroup(setGroup).title}.`,
		failureTitle: "Failed to reorder sets",
		dragByGrip: template,
	});
	const [expanded, setExpanded] = useState(activeWorkout);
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
	const {
		title: groupTitle,
		isSuperset,
		exercises,
		replaceableExercise,
		lastPerformances,
		rows,
	} = useMemo(
		() =>
			describeSetGroup(
				{ type: setGroup.type, sets },
				activeWorkout ? lastPerformanceByExercise : undefined,
			),
		[activeWorkout, lastPerformanceByExercise, setGroup.type, sets],
	);
	const primaryExercise = exercises[0];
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
			await createSetMutation.mutateAsync({
				setGroupId: setGroup.id,
				exerciseIds: exercises.map(({ id }) => id),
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
	const setPositions = rows.map(({ set, exerciseName }) => ({
		id: set.id,
		label: formatSetSummary(set, exerciseName),
	}));
	const draggingSet = setPositions.find(({ id }) => id === draggingSetId);
	const handle = (
		<Button
			variant="ghost"
			size="icon"
			className="touch-none text-muted-foreground"
			{...attributes}
			{...listeners}
			aria-label={`Drag to reorder ${groupTitle}`}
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
				owner={owner}
				groupTitle={groupTitle}
				chooseReturnFocus={chooseReturnFocus}
				returnFocusRef={deleteReturnFocus}
			/>
			<AddSupersetExerciseModal
				open={showAddSupersetExercise}
				onClose={() => setShowAddSupersetExercise(false)}
				setGroup={setGroup}
			/>
			{replaceableExercise && (
				<ReplaceExerciseModal
					open={showReplace}
					onClose={() => setShowReplace(false)}
					currentExercise={replaceableExercise}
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
							<div className="relative flex size-10 shrink-0 overflow-hidden rounded-lg">
								{primaryExercise ? (
									<AvatarPicture exercise={primaryExercise} />
								) : (
									<span className="flex size-full items-center justify-center rounded-lg bg-destructive/10">
										<AlertCircle className="h-4 w-4 text-destructive" />
									</span>
								)}
							</div>
							{isSuperset && (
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
								{replaceableExercise && (
									<DropdownMenuItem onSelect={() => setShowReplace(true)}>
										Replace with similar exercise
									</DropdownMenuItem>
								)}
								{exercises.map((exercise) => (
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
							{replaceableExercise && (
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
							{isSuperset ? (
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
										{exercises.map((groupExercise) => (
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
						{lastPerformances.length > 0 && (
							<div
								className={`px-4 py-2 text-xs text-muted-foreground border-b border-border/50 bg-muted/25 flex gap-1.5 ${isSuperset ? "items-start" : "items-center"}`}
							>
								<History
									className={`h-3.5 w-3.5 shrink-0 text-muted-foreground/80 ${isSuperset ? "mt-0.5" : ""}`}
								/>
								<div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
									{lastPerformances.map(
										({ exerciseId, exerciseName, performance }) => (
											<span key={exerciseId}>
												{isSuperset ? (
													<span className="font-medium text-foreground/80">
														{exerciseName}:
													</span>
												) : (
													"Last performed"
												)}{" "}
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
							<DndContext id={`sets-${setGroup.id}`} {...dragProps}>
								<SortableContext
									items={setIds}
									strategy={verticalListSortingStrategy}
								>
									{rows.map(
										(
											{
												set,
												setNumber,
												roundNumber,
												previousSet,
												exerciseName,
											},
											rowIndex,
										) => {
											const rowExercise = isSuperset ? set.exercise : undefined;
											return (
												<WorkoutSetRow
													key={`set-row-${set.id}`}
													view={view}
													set={set}
													setNum={setNumber}
													units={units}
													origin={{
														owner,
														setGroup,
														groupPosition: position,
														position: rowIndex,
													}}
													previousSet={previousSet}
													exerciseName={exerciseName}
													next={set.id === nextId}
													round={
														activeWorkout && isSuperset
															? roundNumber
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

						{/* With no visible exercise there is no Add Set; the rest stay right. */}
						<div
							className={`flex items-center p-3 border-t border-border/50 ${primaryExercise ? "justify-between" : "justify-end"}`}
						>
							{!primaryExercise ? null : isSuperset ? (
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
										{exercises.map((groupExercise) => (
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
									onClick={() => {
										void handleAddForExercise(primaryExercise.id);
									}}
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
				<div className="sr-only">
					<InlineFeedback message={positionMessage} />
				</div>
			</Collapsible>
		</>
	);
};
export default WorkoutSetGroup;
