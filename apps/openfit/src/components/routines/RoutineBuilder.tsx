import { ChevronLeft, Plus, Trash2 } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { EditDayModal } from "@/components/routines/EditDayModal";
import {
	hasUncommittedFocus,
	InlineField,
} from "@/components/routines/InlineField";
import { RoutineDayEditor } from "@/components/routines/RoutineDayEditor";
import { Button } from "@/components/ui/Button";
import { ConfirmDeletion } from "@/components/ui/ConfirmDeletion";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { useDeleteRoutine, useUpdateRoutine } from "@/hooks";
import { focusOpener } from "@/lib/focus-opener";
import { formatSchedule } from "@/lib/routine-schedule";
import type { RoutineWithDays } from "@/lib/types";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

/** Matches the md breakpoint where the day rail sits beside the workspace. */
const PHONE_LAYOUT = "(width < 48rem)";

/**
 * Edits a routine one day at a time: a day rail beside a single-day workspace on wider
 * screens, or a day list and one day with an All days return on phones. It never starts
 * workouts.
 */
export function RoutineBuilder({
	open,
	onClose,
	routine,
	onDeleted,
}: {
	open: boolean;
	onClose: () => void;
	routine: RoutineWithDays;
	/** Moves focus somewhere useful once the builder's trigger is gone. */
	onDeleted?: () => void;
}): ReactNode {
	const updateRoutine = useUpdateRoutine();
	const deleteRoutine = useDeleteRoutine();
	const phone = useMediaQuery(PHONE_LAYOUT);
	const [selectedId, setSelectedId] = useState<string>();
	// Visited days stay mounted, so their expanded groups survive a switch.
	const [visited, setVisited] = useState<string[]>([]);
	const [message, setMessage] = useState<string>();
	const [isAddingDay, setIsAddingDay] = useState(false);
	const [isDeleting, setIsDeleting] = useState(false);
	const deleted = useRef(false);
	const scrollTops = useRef(new Map<string, number>());
	const workspaces = useRef(new Map<string, HTMLElement>());
	const dayButtons = useRef(new Map<string, HTMLButtonElement>());
	const allDays = useRef<HTMLButtonElement>(null);
	const addDay = useRef<HTMLButtonElement>(null);
	const pendingFocus = useRef<() => HTMLElement | null | undefined>(null);
	const days = routine.routineDays;
	const selected = days.find((day) => day.id === selectedId);
	const announce = (next: string) => {
		// Repeat announcements of the same text by clearing first.
		setMessage(undefined);
		queueMicrotask(() => setMessage(next));
	};
	const select = (id: string | undefined) => {
		if (selected) {
			scrollTops.current.set(
				selected.id,
				workspaces.current.get(selected.id)?.scrollTop ?? 0,
			);
		}
		const previous = selected?.id;
		if (id) {
			setVisited((ids) => (ids.includes(id) ? ids : [...ids, id]));
			pendingFocus.current = () =>
				phone ? allDays.current : dayButtons.current.get(id);
		} else {
			pendingFocus.current = () =>
				previous ? dayButtons.current.get(previous) : addDay.current;
		}
		setSelectedId(id);
	};
	const shownId = selected?.id;
	// A new day is selected before the refreshed routine lists it.
	useLayoutEffect(() => {
		if (shownId) {
			const workspace = workspaces.current.get(shownId);
			if (workspace) workspace.scrollTop = scrollTops.current.get(shownId) ?? 0;
		}
		const target = pendingFocus.current?.();
		if (!target && shownId !== selectedId) return;
		pendingFocus.current = null;
		target?.focus({ preventScroll: true });
	}, [shownId, selectedId]);
	const close = () => {
		setSelectedId(undefined);
		setVisited([]);
		scrollTops.current.clear();
		onClose();
	};
	return (
		<Dialog
			open={open}
			onOpenChange={(isOpen) => {
				if (!isOpen) close();
			}}
		>
			<DialogContent
				mobile="tall"
				className="flex max-w-5xl flex-col gap-0 overflow-hidden p-0 sm:h-[min(56rem,calc(100dvh-2rem))]"
				onOpenAutoFocus={(event) => {
					// Start on Close rather than editing the routine name.
					const close = (
						event.target as HTMLElement
					).querySelector<HTMLElement>("[data-dialog-close]");
					if (!close) return;
					event.preventDefault();
					close.focus({ preventScroll: true });
				}}
				onEscapeKeyDown={(event) => {
					if (hasUncommittedFocus()) event.preventDefault();
				}}
				onCloseAutoFocus={(event) => {
					if (!deleted.current) return;
					deleted.current = false;
					event.preventDefault();
					onDeleted?.();
				}}
			>
				<DialogTitle className="sr-only">
					Build routine: {routine.name}
				</DialogTitle>
				<header className="tempo-dialog-header grid shrink-0 gap-3 border-b p-4 sm:px-6">
					<InlineField
						label="Routine name"
						required
						value={routine.name}
						announce={announce}
						onCommit={(name) =>
							updateRoutine.mutateAsync({ id: routine.id, name })
						}
					/>
					<InlineField
						label="Routine description"
						multiline
						placeholder="What is this routine for?"
						value={routine.description ?? ""}
						announce={announce}
						onCommit={(description) =>
							updateRoutine.mutateAsync({ id: routine.id, description })
						}
					/>
					<div className="flex flex-wrap items-center gap-2">
						{selected && (
							<Button
								ref={allDays}
								type="button"
								variant="outline"
								size="sm"
								className="md:hidden"
								onClick={() => select(undefined)}
							>
								<ChevronLeft aria-hidden="true" />
								All days
							</Button>
						)}
						<Button
							type="button"
							variant="ghost"
							size="sm"
							className="ms-auto text-destructive"
							aria-label={`Delete routine: ${routine.name}`}
							onClick={(event) => {
								focusOpener(event);
								setIsDeleting(true);
							}}
						>
							<Trash2 aria-hidden="true" />
							Delete routine
						</Button>
					</div>
				</header>
				<div className="grid min-h-0 flex-1 grid-rows-1 md:grid-cols-[minmax(13rem,1fr)_minmax(0,2.5fr)]">
					<nav
						aria-label="Workout days"
						className={cn(
							"min-h-0 overflow-y-auto overscroll-contain p-4 md:border-e",
							selected && "max-md:hidden",
						)}
					>
						<h3 className="mb-2 text-sm font-semibold">Workout days</h3>
						{days.length > 0 ? (
							<ol className="grid gap-1">
								{days.map((day, index) => (
									<li key={day.id}>
										<button
											ref={(node) => {
												if (node) dayButtons.current.set(day.id, node);
												else dayButtons.current.delete(day.id);
											}}
											type="button"
											aria-current={day.id === selectedId ? "true" : undefined}
											onClick={() => select(day.id)}
											className="tempo-focus tempo-touch-target grid w-full gap-0.5 rounded-control border border-transparent px-3 py-2 text-start hover:bg-accent aria-[current=true]:border-primary aria-[current=true]:bg-accent aria-[current=true]:text-accent-foreground"
										>
											<span className="text-sm font-medium wrap-break-word">
												<span className="tempo-numeric">{index + 1}.</span>{" "}
												{day.description}
											</span>
											<span className="text-xs text-muted-foreground">
												{formatSchedule(day.weekdays)}
											</span>
										</button>
									</li>
								))}
							</ol>
						) : (
							<p className="text-sm text-muted-foreground">
								No workout days yet. Add a day to get started.
							</p>
						)}
						<Button
							ref={addDay}
							type="button"
							className="mt-3 w-full"
							onClick={(event) => {
								focusOpener(event);
								setIsAddingDay(true);
							}}
						>
							<Plus aria-hidden="true" />
							Add day
						</Button>
					</nav>
					<div className={cn("min-h-0", !selected && "max-md:hidden")}>
						{visited.map((id) => {
							const day = days.find((item) => item.id === id);
							if (!day) return null;
							return (
								<section
									key={id}
									ref={(node) => {
										if (node) workspaces.current.set(id, node);
										else workspaces.current.delete(id);
									}}
									aria-label={day.description}
									hidden={id !== selectedId}
									className="h-full overflow-y-auto overscroll-contain p-4 sm:px-6"
								>
									<RoutineDayEditor
										day={day}
										announce={announce}
										onDeleted={(returnFocus) => {
											returnFocus.current = addDay.current;
											setVisited((ids) => ids.filter((item) => item !== id));
											scrollTops.current.delete(id);
											setSelectedId(undefined);
											announce(`${day.description} deleted.`);
										}}
									/>
								</section>
							);
						})}
						{!selected && (
							<p className="p-6 text-sm text-muted-foreground">
								Choose a day to edit.
							</p>
						)}
					</div>
				</div>
				<div className="sr-only">
					<InlineFeedback message={message} />
				</div>
				<EditDayModal
					open={isAddingDay}
					onClose={() => setIsAddingDay(false)}
					routineId={routine.id}
					onSuccess={(id) => select(id)}
				/>
				<ConfirmDeletion
					open={isDeleting}
					onClose={() => setIsDeleting(false)}
					title={`Delete ${routine.name}?`}
					description={`This removes ${days.length} workout ${days.length === 1 ? "day" : "days"} and their exercises. Logged workouts stay in Logs.`}
					action="Delete routine"
					onConfirm={async () => {
						await deleteRoutine.mutateAsync(routine.id);
						deleted.current = true;
						close();
					}}
				/>
			</DialogContent>
		</Dialog>
	);
}
