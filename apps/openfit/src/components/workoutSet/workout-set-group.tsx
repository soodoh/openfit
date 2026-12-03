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
	Edit,
	GripVertical,
	History,
	Image as ImageIcon,
	Info,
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
import { useCreateSet, useReorderSets } from "@/hooks";
import { toast } from "@/lib/toast";
import type {
	ExerciseLastPerformance,
	SetGroupWithRelations,
	SetWithRelations,
	Units,
} from "@/lib/types";
import { ListView, SetType } from "@/lib/types";
import { BulkEditSetModal } from "./bulk-edit-set-modal";
import { EditSetCommentModal } from "./edit-set-comment-modal";
import { WorkoutSetRow } from "./workout-set-row";
export const WorkoutSetGroup = ({
	view,
	setGroup,
	isReorderActive,
	units,
	startRestTimer,
	lastPerformance,
}: {
	view: ListView;
	setGroup: SetGroupWithRelations;
	isReorderActive: boolean;
	units: Units;
	startRestTimer: (seconds: number) => void;
	lastPerformance?: ExerciseLastPerformance;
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
		| {
				id: string;
				name: string;
				imageUrl: string | null | undefined;
		  }
		| undefined
	>(undefined);
	const [showBulkEdit, setShowBulkEdit] = useState(false);
	const [showComment, setShowComment] = useState(false);
	const [showDelete, setShowDelete] = useState(false);
	const [showReplace, setShowReplace] = useState(false);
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
	const exercise = sets[0]?.exercise;
	const setIds = useMemo(() => sets.map((s) => s.id), [sets]);
	const setsWithNumber = useMemo(() => {
		const numberedSets: Array<{ set: SetWithRelations; setNum: number }> = [];
		let normalSetCount = 0;
		for (const set of sets) {
			if (set.type === SetType.NORMAL) {
				normalSetCount += 1;
			}
			numberedSets.push({ set, setNum: normalSetCount });
		}
		return numberedSets;
	}, [sets]);
	const mouseSensor = useSensor(MouseSensor);
	const touchSensor = useSensor(TouchSensor);
	const keyboardSensor = useSensor(KeyboardSensor);
	const sensors = useSensors(mouseSensor, touchSensor, keyboardSensor);
	const handleAdd = async () => {
		if (!exercise) {
			return;
		}
		await createSetMutation.mutateAsync({
			setGroupId: setGroup.id,
			exerciseId: exercise.id,
		});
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
			{exercise && (
				<ReplaceExerciseModal
					open={showReplace}
					onClose={() => setShowReplace(false)}
					currentExercise={exercise}
					setGroupId={setGroup.id}
				/>
			)}
			<Collapsible open={!isReorderActive && expanded} className="w-full">
				<div
					ref={setNodeRef}
					style={{ transform: CSS.Transform.toString(transform), transition }}
					className="flex items-center justify-between p-4 hover:bg-muted/30 transition-colors"
				>
					<CollapsibleTrigger
						onClick={() => setExpanded(!expanded)}
						className="flex items-center gap-3 flex-1 text-left"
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

						<Avatar className="h-10 w-10 rounded-lg">
							{exercise ? (
								<>
									<AvatarImage
										src={exercise.imageUrl ?? undefined}
										alt={exercise.name}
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

						<div className="flex-1 min-w-0">
							<div
								className={`font-medium text-sm truncate ${
									isCompleted
										? "line-through text-muted-foreground"
										: "text-foreground"
								}`}
							>
								{exercise?.name ?? "Unknown exercise"}
							</div>
							<div className="flex items-center gap-2 text-xs text-muted-foreground">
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

					{!isReorderActive && exercise && (
						<div className="flex items-center gap-1">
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
							<Button
								type="button"
								variant="ghost"
								size="icon"
								aria-label="View exercise details"
								className="h-8 w-8 text-muted-foreground hover:text-foreground"
								onClick={() => setSelectedExercise(exercise)}
							>
								<Info className="h-4 w-4" />
							</Button>
						</div>
					)}
				</div>

				<CollapsibleContent>
					<div className="bg-muted/20">
						{view === ListView.CurrentSession &&
							lastPerformance &&
							lastPerformance.sets.length > 0 && (
								<div className="px-4 py-2 text-xs text-muted-foreground border-b border-border/50 bg-muted/25 flex items-center gap-1.5">
									<History className="h-3.5 w-3.5 shrink-0 text-muted-foreground/80" />
									<span>
										Last performed {dayjs(lastPerformance.date).format("MMM D")}{" "}
										· {lastPerformance.sets.length}{" "}
										{lastPerformance.sets.length === 1 ? "set" : "sets"}
									</span>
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
									{setsWithNumber.map(({ set, setNum }, index) => {
										const previousSet =
											view === ListView.CurrentSession
												? lastPerformance?.sets[index]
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
											/>
										);
									})}
								</SortableContext>
							</DndContext>
						</div>

						<div className="flex items-center justify-between p-3 border-t border-border/50">
							<Button
								onClick={handleAdd}
								variant="ghost"
								size="sm"
								className="text-muted-foreground hover:text-foreground"
							>
								<Plus className="h-4 w-4 mr-2" />
								Add Set
							</Button>
							<div className="flex items-center gap-1">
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
