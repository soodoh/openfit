import { createFileRoute } from "@tanstack/react-router";
import { Dumbbell, Loader2, Search } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { CreateRoutine } from "@/components/routines/CreateRoutine";
import { RoutinePanel } from "@/components/routines/RoutinePanel";
import {
	ActiveWorkoutCheckFeedback,
	hasCheckedForActiveWorkout,
} from "@/components/sessions/ActiveWorkoutCheckFeedback";
import { Input } from "@/components/ui/Input";
import { RetryFeedback } from "@/components/ui/RetryFeedback";
import { useCurrentSession, useInView, useRoutines } from "@/hooks";
import { hasFailedWithoutData, useInlineRetry } from "@/hooks/use-inline-retry";
import { useNextPage } from "@/hooks/use-next-page";

function RoutinesSkeleton() {
	return (
		<div className="grid gap-4">
			{[1, 2, 3].map((i) => (
				<div key={i} className="h-40 rounded-card bg-muted/60 animate-pulse" />
			))}
		</div>
	);
}
function EmptyState() {
	return (
		<div className="flex flex-col items-center justify-center py-16 px-4">
			<div className="w-20 h-20 rounded-full bg-muted flex items-center justify-center mb-6">
				<Dumbbell
					aria-hidden="true"
					className="w-10 h-10 text-muted-foreground"
				/>
			</div>
			<h2 className="text-xl font-semibold text-foreground mb-2">
				No routines yet
			</h2>
			<p className="text-muted-foreground text-center max-w-md mb-6">
				Create your first workout routine to start tracking your fitness
				journey. Organize your workouts by day and build consistent habits.
			</p>
			<CreateRoutine variant="empty-state" />
		</div>
	);
}
/** Loaded routines are a page of the list, so never present them as its total. */
function resultsLine(
	count: number,
	hasMore: boolean,
	moreFailed: boolean,
	isSearching: boolean,
): string {
	const noun = count === 1 ? "routine" : "routines";
	if (!hasMore) return `${count} ${noun} ${isSearching ? "found" : "total"}`;
	return moreFailed
		? `${count} ${noun} shown`
		: `${count} ${noun} shown, more load as you scroll`;
}
function RoutinesPage() {
	const [searchQuery, setSearchQuery] = useState("");
	const isSearching = searchQuery.trim().length > 0;
	const search = isSearching ? searchQuery : undefined;
	const routinesQuery = useRoutines({ search });
	const {
		data: routinesData,
		isPending: routinesPending,
		hasNextPage,
		isFetchingNextPage,
	} = routinesQuery;
	const routines = useMemo(
		() => routinesData?.pages.flatMap((page) => page.page) ?? [],
		[routinesData],
	);
	const currentCheck = useCurrentSession();
	const currentSession = currentCheck.data;
	const activeNoteId = useId();
	const checkNoteId = useId();
	// Only one workout runs at a time, so no start until the check has succeeded
	const startBlockedNoteId = currentSession
		? activeNoteId
		: hasCheckedForActiveWorkout(currentCheck)
			? undefined
			: checkNoteId;
	const heading = useRef<HTMLHeadingElement>(null);
	const searchField = useRef<HTMLInputElement>(null);
	const list = useRef<HTMLDivElement>(null);
	// The search field, or the heading when there is nothing to search
	const recoveryFocus = useMemo(
		() => ({
			get current() {
				return searchField.current ?? heading.current;
			},
		}),
		[],
	);
	const routinesRetry = useInlineRetry({
		failed: hasFailedWithoutData(routinesQuery),
		ready: routinesData !== undefined,
		isFetching: routinesQuery.isFetching,
		refetch: routinesQuery.refetch,
		focusRef: recoveryFocus,
		resetKey: search,
	});
	// Shown in place of the routines, until a retry has settled
	const recovering = routinesRetry.failed || routinesRetry.retrying;
	// Pending also covers a load paused offline, which isLoading does not
	const hasNoRoutines =
		!routinesPending && !recovering && routines.length === 0;
	const { ref: sentinelRef, inView } = useInView();
	const nextPageRetry = useNextPage({
		query: routinesQuery,
		hasNextPage: Boolean(hasNextPage),
		inView,
		listKey: search ?? "",
		listRef: list,
	});
	return (
		<div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<h1
						ref={heading}
						tabIndex={-1}
						className="text-3xl font-bold tracking-tight text-foreground focus:outline-none"
					>
						Routines
					</h1>
					<p className="text-muted-foreground mt-1">
						Manage your workout routines and training schedules
					</p>
				</div>
				{routines.length > 0 && <CreateRoutine />}
			</div>

			{(routines.length > 0 || isSearching) && (
				<div className="relative mt-6 max-w-md">
					<Search
						aria-hidden="true"
						className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
					/>
					<Input
						ref={searchField}
						type="search"
						aria-label="Search routines"
						placeholder="Search routines..."
						value={searchQuery}
						onChange={(e) => setSearchQuery(e.target.value)}
						className="pl-10"
					/>
				</div>
			)}

			<div className="mt-6">
				{currentSession && routines.length > 0 && (
					<p
						id={activeNoteId}
						className="mb-4 rounded-inset bg-muted px-3 py-2 text-sm text-muted-foreground"
					>
						A workout is in progress. Finish it or resume it before starting
						another day.
					</p>
				)}

				{/* No space around the region while it has nothing to say */}
				<div className="has-[p:not(:empty)]:mb-4">
					<ActiveWorkoutCheckFeedback
						id={checkNoteId}
						check={currentCheck}
						focusRef={heading}
					/>
				</div>

				<RetryFeedback
					state={routinesRetry}
					errorText="Could not load your routines."
					loadingText="Loading routines…"
					label="Retry loading routines"
				/>

				{routinesPending && !recovering && <RoutinesSkeleton />}

				{hasNoRoutines && !isSearching && <EmptyState />}

				{hasNoRoutines && isSearching && (
					<div className="flex flex-col items-center justify-center py-16 px-4">
						<h2 className="text-lg font-medium text-foreground mb-1">
							No routines found
						</h2>
						<p className="text-muted-foreground text-center text-sm">
							No routines match &quot;{searchQuery}&quot;
						</p>
					</div>
				)}

				{routines.length > 0 && (
					<>
						<p className="text-sm text-muted-foreground mb-4">
							{resultsLine(
								routines.length,
								Boolean(hasNextPage),
								nextPageRetry.failed || nextPageRetry.retrying,
								isSearching,
							)}
						</p>
						<div ref={list} className="grid gap-4">
							{routines.map((routine) => (
								<RoutinePanel
									key={routine.id}
									routine={routine}
									startBlockedNoteId={startBlockedNoteId}
									onDeleted={() => heading.current?.focus()}
								/>
							))}
						</div>

						{hasNextPage && (
							<div ref={sentinelRef} className="flex justify-center mt-8">
								{isFetchingNextPage && !nextPageRetry.retrying && (
									<Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
								)}
							</div>
						)}
						{/* Outside the sentinel, so Retry outlasts the last page arriving */}
						<div className="has-[p:not(:empty)]:mt-4">
							<RetryFeedback
								state={nextPageRetry}
								errorText="Could not load more routines."
								loadingText="Loading more routines…"
								label="Retry loading more routines"
							/>
						</div>
					</>
				)}
			</div>
		</div>
	);
}
export const Route = createFileRoute("/routines")({
	component: RoutinesPage,
});
export default Route;
