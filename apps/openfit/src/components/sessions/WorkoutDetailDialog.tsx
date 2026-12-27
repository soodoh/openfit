import { Link } from "@tanstack/react-router";
import dayjs from "dayjs";
import { Pencil, Play, Star, Trash2, Trophy } from "lucide-react";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { Button } from "@/components/ui/Button";
import { DeletionPanel } from "@/components/ui/DeletionPanel";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { RetryFeedback } from "@/components/ui/RetryFeedback";
import { WorkoutList } from "@/components/workoutSet/WorkoutList";
import { WorkoutRestProvider } from "@/components/workoutSet/WorkoutRestContext";
import { useDeleteSession, useSession, useUnits } from "@/hooks";
import { hasFailedWithoutData, useInlineRetry } from "@/hooks/use-inline-retry";
import { useWorkoutRest } from "@/hooks/use-workout-rest";
import type { Units, WorkoutSession } from "@/lib/types";
import { ListView } from "@/lib/types";
import { formatWorkoutDuration } from "@/lib/workout-logs";
import { EditWorkoutForm } from "./EditWorkoutForm";
import { RestTimer } from "./RestTimer";

type View = "detail" | "edit" | "delete";

function ActiveWorkoutSets({
	session,
	units,
}: {
	session: WorkoutSession;
	units: Units;
}) {
	const rest = useWorkoutRest(session.id);
	return (
		<>
			<RestTimer rest={rest} />
			<WorkoutRestProvider start={rest.start}>
				<WorkoutList
					view={ListView.CurrentSession}
					sessionOrDayId={session.id}
					setGroups={session.setGroups}
					units={units}
				/>
			</WorkoutRestProvider>
		</>
	);
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="rounded-well border bg-card px-3 py-2.5">
			<dt className="text-xs text-muted-foreground">{label}</dt>
			<dd className="tempo-numeric mt-1 text-sm font-semibold">{children}</dd>
		</div>
	);
}

function DeleteConfirmation({
	session,
	onCancel,
	onDeleted,
	onPendingChange,
}: {
	session: WorkoutSession;
	onCancel: () => void;
	onDeleted: () => void;
	onPendingChange: (pending: boolean) => void;
}) {
	const deleteSession = useDeleteSession();
	return (
		<DeletionPanel
			action="Delete workout"
			failure="Couldn't delete this workout. Try again."
			onConfirm={() => deleteSession.mutateAsync(session.id)}
			onCancel={onCancel}
			onDeleted={onDeleted}
			onPendingChange={onPendingChange}
		>
			<p className="text-sm">
				Delete <strong>{session.name}</strong> and its logged sets? This can’t
				be undone.
			</p>
		</DeletionPanel>
	);
}

/**
 * The shared workout detail. Edit and Delete replace its content in the same dialog, and
 * any close request from them returns to the detail first.
 */
export const WorkoutDetailDialog = ({
	sessionId,
	open,
	onClose,
	isActive = false,
	prCount,
	onCloseAutoFocus,
}: {
	sessionId: string | undefined;
	open: boolean;
	onClose: () => void;
	isActive?: boolean;
	prCount?: number;
	/** Choose where focus lands after closing (call `preventDefault` to take over). */
	onCloseAutoFocus?: (event: Event) => void;
}): ReactNode => {
	const [state, setState] = useState<{
		id?: string;
		view: View;
		/** A deletion from this dialog removed the workout. */
		deleted?: boolean;
	}>({
		id: sessionId,
		view: "detail",
	});
	if (state.id !== sessionId) {
		setState({ id: sessionId, view: "detail" });
	}
	const chosenView = state.id === sessionId ? state.view : "detail";
	const [editDirty, setEditDirty] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const returnFocus = useRef<"edit" | "delete" | null>(null);
	const editButton = useRef<HTMLButtonElement>(null);
	const deleteButton = useRef<HTMLButtonElement>(null);
	const workoutQuery = useSession(sessionId);
	const unitsQuery = useUnits();
	const { data } = workoutQuery;
	const units = unitsQuery.data;
	// A deletion started here empties the record before this dialog has closed.
	const deletedHere =
		(chosenView === "delete" && deleting) || state.deleted === true;
	// A workout that was not found is a successful response without data.
	const notFound = !data && workoutQuery.dataUpdatedAt > 0 && !deletedHere;
	// Not-found replaces an edit or confirmation, leaving nothing to go back to.
	const view = notFound ? "detail" : chosenView;
	const lastSession = useRef<WorkoutSession | undefined>(undefined);
	if (data) lastSession.current = data;
	const session =
		data ??
		(!notFound && lastSession.current?.id === sessionId
			? lastSession.current
			: undefined);

	const titleRef = useRef<HTMLHeadingElement>(null);
	const workoutFailed = !session && hasFailedWithoutData(workoutQuery);
	// A workout that was not found needs no units.
	const unitsFailed = !notFound && hasFailedWithoutData(unitsQuery);
	const loadRetry = useInlineRetry({
		failed: workoutFailed || unitsFailed,
		// A workout that was not found has loaded too: there is nothing to retry.
		ready: notFound || (units !== undefined && session !== undefined),
		isFetching:
			(workoutFailed && workoutQuery.isFetching) ||
			(unitsFailed && unitsQuery.isFetching),
		refetch: async () => {
			// Joins a first load still under way, so that its failure brings Retry back.
			const join = { cancelRefetch: false };
			const results = await Promise.all([
				session ? undefined : workoutQuery.refetch(join),
				units ? undefined : unitsQuery.refetch(join),
			]);
			return {
				isSuccess: results.every((result) => result?.isSuccess ?? true),
			};
		},
		focusRef: titleRef,
		resetKey: sessionId,
	});

	const showView = (next: View) => {
		if (next === "detail" && view !== "detail") returnFocus.current = view;
		if (next !== "edit") setEditDirty(false);
		if (next !== "delete") setDeleting(false);
		setState({ id: sessionId, view: next });
	};
	useEffect(() => {
		if (view !== "detail" || !returnFocus.current) return;
		const target =
			returnFocus.current === "edit"
				? editButton.current
				: deleteButton.current;
		returnFocus.current = null;
		target?.focus();
	}, [view]);
	const handleDirtyChange = useCallback((dirty: boolean) => {
		setEditDirty(dirty);
	}, []);

	const handleOpenChange = (next: boolean) => {
		// A pending deletion settles before the dialog can close or go back.
		if (next || (view === "delete" && deleting)) return;
		if (view === "detail") onClose();
		else showView("detail");
	};

	let title: string;
	let content: ReactNode;
	// The retry stays until focus has moved off it.
	if (!session || !units || loadRetry.retrying) {
		title = loadRetry.failed ? "Workout unavailable" : "Loading workout";
		// Focus lands on the title as a retry finishes, so it says what loaded by then.
		if (notFound) title = "Workout not found";
		else if (session && units) title = session.name || "Workout";
		content = (
			<div className="px-6 py-10 text-center text-muted-foreground [&_p]:justify-center">
				<RetryFeedback
					state={loadRetry}
					errorText="Couldn't load this workout."
					loadingText="Loading workout…"
					label="Try again"
					pending={!notFound}
					message={notFound ? "This workout no longer exists." : undefined}
				/>
			</div>
		);
	} else if (view === "edit") {
		title = "Edit workout";
		content = (
			<EditWorkoutForm
				session={session}
				onCancel={() => showView("detail")}
				onSaved={() => showView("detail")}
				onDirtyChange={handleDirtyChange}
			/>
		);
	} else if (view === "delete") {
		title = "Delete workout?";
		content = (
			<DeleteConfirmation
				session={session}
				onCancel={() => showView("detail")}
				onDeleted={() => {
					setState({ id: sessionId, view: "delete", deleted: true });
					onClose();
				}}
				onPendingChange={setDeleting}
			/>
		);
	} else {
		title = session.name || "Workout";
		const duration = formatWorkoutDuration(session.startTime, session.endTime);
		const setCount = session.setGroups.reduce(
			(total, group) => total + group.sets.length,
			0,
		);
		const exerciseCount = session.setGroups.length;
		content = (
			<>
				<DialogBody className="px-6 pb-6">
					<dl className="grid grid-cols-3 gap-2 py-4">
						<Stat label="Duration">
							{duration ?? (isActive ? "In progress" : "—")}
						</Stat>
						<Stat label="Rating">
							{session.impression ? (
								<span className="inline-flex items-center gap-1">
									<Star
										aria-hidden="true"
										className="size-3.5 fill-amber-400 text-amber-400"
									/>
									{session.impression} / 5
								</span>
							) : (
								"Unrated"
							)}
						</Stat>
						<Stat label="Sets">
							{setCount}
							<span className="block text-xs font-normal text-muted-foreground">
								{exerciseCount} {exerciseCount === 1 ? "exercise" : "exercises"}
							</span>
						</Stat>
					</dl>
					<section aria-labelledby="workout-detail-notes" className="mb-4">
						<h3
							id="workout-detail-notes"
							className="text-xs text-muted-foreground"
						>
							Notes
						</h3>
						<p className="mt-1 text-sm whitespace-pre-wrap wrap-anywhere">
							{session.notes || "No notes"}
						</p>
					</section>
					{isActive && (
						<Button asChild className="mb-4 w-full">
							<Link to="/workout" state={{ workoutOrigin: "/logs" }}>
								Continue Workout
							</Link>
						</Button>
					)}
					<section
						aria-labelledby="workout-detail-exercises"
						className="border-t pt-3"
					>
						<h3
							id="workout-detail-exercises"
							className="mb-2 text-sm font-semibold"
						>
							Exercises
						</h3>
						{isActive ? (
							<ActiveWorkoutSets
								key={session.id}
								session={session}
								units={units}
							/>
						) : (
							<WorkoutList
								view={ListView.ViewSession}
								sessionOrDayId={session.id}
								setGroups={session.setGroups}
								units={units}
							/>
						)}
					</section>
				</DialogBody>
				<DialogFooter className="justify-between border-t bg-muted/30 px-6 py-4">
					<Button
						ref={deleteButton}
						type="button"
						variant="outline"
						className="text-destructive-fg"
						onClick={() => showView("delete")}
					>
						<Trash2 aria-hidden="true" />
						Delete workout
					</Button>
					<Button
						ref={editButton}
						type="button"
						onClick={() => showView("edit")}
					>
						<Pencil aria-hidden="true" />
						Edit workout
					</Button>
				</DialogFooter>
			</>
		);
	}

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogContent
				mobile="tall"
				dirty={view === "edit" && editDirty}
				onCloseAutoFocus={onCloseAutoFocus}
				scroll="body"
				className="sm:max-w-[700px]"
			>
				<DialogHeader className="shrink-0 border-b px-6 pt-6 pb-4">
					{session && (
						<p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
							<span>
								{dayjs(session.startTime).format("dddd, MMMM D, YYYY · h:mm A")}
							</span>
							{isActive && (
								<span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
									<Play aria-hidden="true" className="size-2.5 fill-current" />
									In Progress
								</span>
							)}
							{prCount !== undefined && prCount > 0 && (
								<span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
									<Trophy aria-hidden="true" className="size-3" />
									{prCount} {prCount === 1 ? "PR" : "PRs"}
								</span>
							)}
						</p>
					)}
					{/* Stays through every state, so focus can rest on it after a retry. */}
					<DialogTitle
						ref={titleRef}
						tabIndex={-1}
						className="tempo-focus text-xl font-bold tracking-tight wrap-anywhere"
					>
						{title}
					</DialogTitle>
					<DialogDescription className="sr-only">
						{view === "edit"
							? `Update the name, time, rating and notes for ${session?.name ?? "this workout"}.`
							: "Workout details, exercises and sets."}
					</DialogDescription>
				</DialogHeader>
				{content}
			</DialogContent>
		</Dialog>
	);
};

export default WorkoutDetailDialog;
