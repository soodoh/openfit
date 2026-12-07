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
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { WorkoutList } from "@/components/workoutSet/WorkoutList";
import { useDeleteSession, useSession } from "@/hooks";
import { useWorkoutRest } from "@/hooks/use-workout-rest";
import type { Units, WorkoutSessionWithData } from "@/lib/types";
import { ListView } from "@/lib/types";
import { formatWorkoutDuration } from "@/lib/workout-logs";
import { EditWorkoutForm } from "./EditWorkoutForm";
import { RestTimer } from "./RestTimer";

type View = "detail" | "edit" | "delete";

function ActiveWorkoutSets({
	session,
	units,
}: {
	session: WorkoutSessionWithData;
	units: Units;
}) {
	const rest = useWorkoutRest(session.id);
	return (
		<>
			<RestTimer rest={rest} />
			<WorkoutList
				view={ListView.CurrentSession}
				sessionOrDayId={session.id}
				setGroups={session.setGroups}
				units={units}
				startRestTimer={rest.start}
			/>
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
}: {
	session: WorkoutSessionWithData;
	onCancel: () => void;
	onDeleted: () => void;
}) {
	const deleteSession = useDeleteSession();
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | undefined>(undefined);
	const cancel = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		cancel.current?.focus();
	}, []);
	const confirm = async () => {
		setPending(true);
		setError(undefined);
		try {
			await deleteSession.mutateAsync(session.id);
			onDeleted();
		} catch {
			setPending(false);
			setError("Couldn't delete this workout. Try again.");
		}
	};
	return (
		<>
			<div className="flex-1 space-y-3 overflow-y-auto px-6 py-5">
				<p className="text-sm">
					Delete <strong>{session.name}</strong> and its logged sets? This can’t
					be undone.
				</p>
				<InlineFeedback message={error} error />
			</div>
			<DialogFooter className="border-t bg-muted/30 px-6 py-4">
				<Button
					ref={cancel}
					type="button"
					variant="ghost"
					onClick={onCancel}
					disabled={pending}
				>
					Cancel
				</Button>
				<Button
					type="button"
					variant="destructive"
					onClick={confirm}
					disabled={pending}
				>
					{pending ? "Deleting…" : "Delete workout"}
				</Button>
			</DialogFooter>
		</>
	);
}

/**
 * The shared workout detail. Edit and Delete replace its content in the same dialog, and
 * any close request from them returns to the detail first.
 */
export const WorkoutDetailDialog = ({
	sessionId,
	units,
	open,
	onClose,
	isActive = false,
	prCount,
	onCloseAutoFocus,
}: {
	sessionId: string | undefined;
	units: Units;
	open: boolean;
	onClose: () => void;
	isActive?: boolean;
	prCount?: number;
	/** Choose where focus lands after closing (call `preventDefault` to take over). */
	onCloseAutoFocus?: (event: Event) => void;
}): ReactNode => {
	const [state, setState] = useState<{ id?: string; view: View }>({
		id: sessionId,
		view: "detail",
	});
	if (state.id !== sessionId) {
		setState({ id: sessionId, view: "detail" });
	}
	const view = state.id === sessionId ? state.view : "detail";
	const [editDirty, setEditDirty] = useState(false);
	const returnFocus = useRef<"edit" | "delete" | null>(null);
	const editButton = useRef<HTMLButtonElement>(null);
	const deleteButton = useRef<HTMLButtonElement>(null);
	const { data } = useSession(sessionId);
	// Keep showing the workout while a deletion refreshes its (now missing) record.
	const lastSession = useRef<WorkoutSessionWithData | undefined>(undefined);
	if (data) lastSession.current = data;
	const session =
		data ??
		(lastSession.current?.id === sessionId ? lastSession.current : undefined);

	const showView = (next: View) => {
		if (next === "detail" && view !== "detail") returnFocus.current = view;
		if (next !== "edit") setEditDirty(false);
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
		if (next) return;
		if (view === "detail") onClose();
		else showView("detail");
	};

	let title: string;
	let content: ReactNode;
	if (!session) {
		title = "Loading workout";
		content = (
			<p className="px-6 py-10 text-center text-muted-foreground">
				Loading workout…
			</p>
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
				onDeleted={onClose}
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
				<div className="flex-1 overflow-y-auto px-6 pb-6">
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
				</div>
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
				className="flex flex-col gap-0 p-0 sm:max-w-[700px]"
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
					<DialogTitle className="text-xl font-bold tracking-tight wrap-anywhere">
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
