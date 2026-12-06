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
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import dayjs from "dayjs";
import { ArrowUpDown, Dumbbell } from "lucide-react";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useOptimistic,
	useRef,
	useState,
	useTransition,
} from "react";
import { AddExerciseRow } from "@/components/routines/add-exercise-row";
import { RestTimer } from "@/components/sessions/rest-timer";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
	useCountdownTimer,
	useLastPerformance,
	useReorderSetGroups,
} from "@/hooks";
import { resolvePlateUnit } from "@/lib/plate-calculator";
import { triggerRestTimerAlerts } from "@/lib/rest-timer-alerts";
import {
	loadRestTimerState,
	saveRestTimerState,
} from "@/lib/rest-timer-storage";
import { toast } from "@/lib/toast";
import type { RoutineDayId, SetGroupWithRelations, Units } from "@/lib/types";
import { ListView } from "@/lib/types";
import { PlateCalculatorPopover } from "./plate-calculator-popover";
import { WorkoutSetGroup } from "./workout-set-group";

export type RestTimerSnapshot = {
	isRunning: boolean;
	remainingSeconds: number;
	totalSeconds: number;
	openTimer: () => void;
};

export const WorkoutList = ({
	view = ListView.EditTemplate,
	setGroups,
	units,
	sessionOrDayId,
	onRestTimerChange,
}: {
	view: ListView;
	setGroups: SetGroupWithRelations[];
	units: Units;
	sessionOrDayId: RoutineDayId;
	onRestTimerChange?: (snapshot: RestTimerSnapshot) => void;
}): ReactNode => {
	const [, startTransition] = useTransition();
	const [optimisticSetGroups, optimisticUpdateSetGroups] = useOptimistic<
		SetGroupWithRelations[],
		SetGroupWithRelations[]
	>(setGroups, (_, newSetGroups) => newSetGroups);
	const [isReorderActive, setReorderActive] = useState(false);
	const [isTimerOpen, setTimerOpen] = useState(false);
	const [initialTimerConfig] = useState(() => {
		const persisted =
			view === ListView.CurrentSession
				? loadRestTimerState(sessionOrDayId)
				: null;
		const nowMs = Date.now();
		const hasActiveCountdown = Boolean(
			persisted?.endTimeMs && persisted.endTimeMs > nowMs,
		);
		const initialTotalSeconds = persisted?.totalSeconds ?? 90;
		return {
			totalSeconds: initialTotalSeconds,
			muted: persisted?.muted ?? false,
			expiryTimestamp:
				hasActiveCountdown && persisted?.endTimeMs
					? new Date(persisted.endTimeMs)
					: dayjs().add(initialTotalSeconds, "seconds").toDate(),
			autoStart: hasActiveCountdown,
		};
	});
	const [totalSeconds, setTotalSeconds] = useState<number>(
		initialTimerConfig.totalSeconds,
	);
	const [isMuted, setIsMuted] = useState<boolean>(initialTimerConfig.muted);
	const isMutedRef = useRef(isMuted);
	isMutedRef.current = isMuted;
	const totalSecondsRef = useRef(totalSeconds);
	totalSecondsRef.current = totalSeconds;
	const handleTimerExpire = useCallback(() => {
		triggerRestTimerAlerts({ muted: isMutedRef.current });
		if (view === ListView.CurrentSession) {
			saveRestTimerState(sessionOrDayId, {
				endTimeMs: null,
				totalSeconds: totalSecondsRef.current,
				muted: isMutedRef.current,
			});
		}
	}, [sessionOrDayId, view]);
	const timer = useCountdownTimer({
		expiryTimestamp: initialTimerConfig.expiryTimestamp,
		autoStart: initialTimerConfig.autoStart,
		onExpire: handleTimerExpire,
	});
	const openTimer = useCallback(() => {
		setTimerOpen(true);
	}, []);
	useEffect(() => {
		if (view !== ListView.CurrentSession || !onRestTimerChange) {
			return;
		}
		onRestTimerChange({
			isRunning: timer.isRunning,
			remainingSeconds: timer.totalSeconds,
			totalSeconds,
			openTimer,
		});
	}, [
		onRestTimerChange,
		openTimer,
		timer.isRunning,
		timer.totalSeconds,
		totalSeconds,
		view,
	]);
	const handleTimerStateChange = useCallback(
		({
			endTimeMs,
			totalSeconds: nextTotalSeconds,
		}: {
			endTimeMs: number | null;
			totalSeconds: number;
		}) => {
			if (view === ListView.CurrentSession) {
				saveRestTimerState(sessionOrDayId, {
					endTimeMs,
					totalSeconds: nextTotalSeconds,
					muted: isMutedRef.current,
				});
			}
		},
		[sessionOrDayId, view],
	);
	const handleToggleMute = useCallback(() => {
		const nextMuted = !isMutedRef.current;
		isMutedRef.current = nextMuted;
		setIsMuted(nextMuted);
		if (view === ListView.CurrentSession) {
			saveRestTimerState(sessionOrDayId, {
				endTimeMs:
					timer.isRunning && timer.totalSeconds > 0
						? dayjs().add(timer.totalSeconds, "seconds").valueOf()
						: null,
				totalSeconds: totalSecondsRef.current,
				muted: nextMuted,
			});
		}
	}, [sessionOrDayId, timer.isRunning, timer.totalSeconds, view]);
	const reorderSetGroupsMutation = useReorderSetGroups();
	const startRestTimer = (seconds: number) => {
		const nextExpiry = dayjs().add(seconds, "seconds").toDate();
		setTotalSeconds(seconds);
		totalSecondsRef.current = seconds;
		timer.restart(nextExpiry, true);
		setTimerOpen(true);
		if (view === ListView.CurrentSession) {
			saveRestTimerState(sessionOrDayId, {
				endTimeMs: nextExpiry.getTime(),
				totalSeconds: seconds,
				muted: isMutedRef.current,
			});
		}
	};
	const setGroupIds = useMemo(
		() => optimisticSetGroups.map((sg) => sg.id),
		[optimisticSetGroups],
	);
	const exerciseIds = useMemo(() => {
		if (view !== ListView.CurrentSession) {
			return [];
		}
		const ids = new Set<string>();
		for (const setGroup of optimisticSetGroups) {
			for (const set of setGroup.sets) {
				if (set.exerciseId) {
					ids.add(set.exerciseId);
				}
			}
		}
		return Array.from(ids);
	}, [optimisticSetGroups, view]);
	const defaultPlateUnit = useMemo(() => {
		for (const setGroup of optimisticSetGroups) {
			for (const set of setGroup.sets) {
				if (set.weightUnit?.name) {
					return resolvePlateUnit(set.weightUnit.name);
				}
			}
		}
		return resolvePlateUnit(units.weightUnits[0]?.name);
	}, [optimisticSetGroups, units.weightUnits]);
	const lastPerformanceQuery = useLastPerformance(exerciseIds, sessionOrDayId, {
		enabled: view === ListView.CurrentSession && exerciseIds.length > 0,
	});
	const lastPerformanceByExercise = lastPerformanceQuery?.data;
	const mouseSensor = useSensor(MouseSensor);
	const touchSensor = useSensor(TouchSensor);
	const keyboardSensor = useSensor(KeyboardSensor);
	const sensors = useSensors(mouseSensor, touchSensor, keyboardSensor);
	const handleSort = (event: DragEndEvent) => {
		const dragId = event.active.id as string;
		const overId = event.over?.id as string;
		if (!overId || dragId === overId || optimisticSetGroups.length === 0) {
			return;
		}
		const oldIndex = optimisticSetGroups.findIndex((set) => set.id === dragId);
		const newIndex = optimisticSetGroups.findIndex((set) => set.id === overId);
		const newSetGroups = arrayMove(optimisticSetGroups, oldIndex, newIndex);
		startTransition(async () => {
			optimisticUpdateSetGroups(newSetGroups);
			try {
				await reorderSetGroupsMutation.mutateAsync({
					setGroupIds: newSetGroups.map((setGroup) => setGroup.id),
				});
			} catch (error) {
				toast.error({
					title: "Failed to reorder exercises",
					description: error instanceof Error ? error.message : undefined,
				});
			}
		});
	};
	return (
		<div className="pb-4">
			{/* Add Exercise Section */}
			<div className="py-4">
				<div className="rounded-xl border bg-card p-4">
					<div className="flex items-center gap-3 mb-4">
						<div className="w-8 h-8 rounded-lg bg-primary/10 dark:bg-foreground/10 flex items-center justify-center">
							<Dumbbell className="h-4 w-4 text-primary dark:text-foreground" />
						</div>
						<div>
							<h3 className="font-medium text-sm">Add Exercise</h3>
							<p className="text-xs text-muted-foreground">
								Search and add exercises to your workout
							</p>
						</div>
					</div>
					<AddExerciseRow
						sessionOrDayId={sessionOrDayId}
						isSession={view !== ListView.EditTemplate}
					/>
				</div>
			</div>

			{/* Controls Section */}
			<div className="py-2">
				<div className="flex items-center justify-between">
					<div className="flex items-center gap-3 px-1">
						<div className="flex items-center gap-2">
							<Switch
								id="reorder-switch"
								checked={isReorderActive}
								onCheckedChange={setReorderActive}
							/>
							<Label
								htmlFor="reorder-switch"
								className="tempo-touch-target text-sm text-muted-foreground flex items-center gap-1.5 cursor-pointer"
							>
								<ArrowUpDown className="h-3.5 w-3.5" />
								Reorder exercises
							</Label>
						</div>
					</div>

					<div className="flex items-center gap-2">
						<PlateCalculatorPopover defaultUnit={defaultPlateUnit} />
						{view === ListView.CurrentSession && (
							<RestTimer
								open={isTimerOpen}
								setOpen={setTimerOpen}
								totalSeconds={totalSeconds}
								setTotalSeconds={setTotalSeconds}
								timer={timer}
								isMuted={isMuted}
								onToggleMute={handleToggleMute}
								onTimerStateChange={handleTimerStateChange}
							/>
						)}
					</div>
				</div>
			</div>

			{/* Exercise List */}
			{optimisticSetGroups.length > 0 ? (
				<div className="py-4">
					<div className="rounded-xl border bg-card overflow-hidden divide-y divide-border">
						<DndContext
							id="set-groups"
							onDragEnd={handleSort}
							sensors={sensors}
						>
							<SortableContext
								items={setGroupIds}
								strategy={verticalListSortingStrategy}
							>
								{optimisticSetGroups.map((setGroup) => {
									const groupExerciseId = setGroup.sets[0]?.exerciseId;
									const lastPerformance =
										view === ListView.CurrentSession && groupExerciseId
											? lastPerformanceByExercise?.[groupExerciseId]
											: undefined;
									return (
										<WorkoutSetGroup
											view={view}
											key={`set-${setGroup.id}`}
											isReorderActive={isReorderActive}
											setGroup={setGroup}
											units={units}
											startRestTimer={startRestTimer}
											lastPerformance={lastPerformance}
											lastPerformanceByExercise={
												view === ListView.CurrentSession
													? lastPerformanceByExercise
													: undefined
											}
										/>
									);
								})}
							</SortableContext>
						</DndContext>
					</div>
				</div>
			) : (
				<div className="py-8">
					<div className="text-center py-12 rounded-xl border border-dashed bg-muted/20">
						<div className="w-12 h-12 rounded-full bg-muted/50 flex items-center justify-center mx-auto mb-4">
							<Dumbbell className="h-6 w-6 text-muted-foreground" />
						</div>
						<h3 className="font-medium text-muted-foreground mb-1">
							No exercises yet
						</h3>
						<p className="text-sm text-quiet-foreground">
							Add your first exercise using the form above
						</p>
					</div>
				</div>
			)}
		</div>
	);
};

export default WorkoutList;
