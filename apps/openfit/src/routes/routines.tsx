import { createFileRoute } from "@tanstack/react-router";
import { Dumbbell, Loader2, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CreateRoutine } from "@/components/routines/CreateRoutine";
import { RoutinePanel } from "@/components/routines/RoutinePanel";
import { Input } from "@/components/ui/Input";
import { useCurrentSession, useInView, useRoutines } from "@/hooks";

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
function RoutinesPage() {
	const [searchQuery, setSearchQuery] = useState("");
	const isSearching = searchQuery.trim().length > 0;
	const {
		data: routinesData,
		isLoading: routinesLoading,
		fetchNextPage,
		hasNextPage,
		isFetchingNextPage,
	} = useRoutines({ search: isSearching ? searchQuery : undefined });
	const routines = useMemo(
		() => routinesData?.pages.flatMap((page) => page.page) ?? [],
		[routinesData],
	);
	const totalCount = routines.length;
	const { data: currentSession } = useCurrentSession();
	const activeNoteId = useId();
	const heading = useRef<HTMLHeadingElement>(null);
	const { ref: sentinelRef, inView } = useInView();
	useEffect(() => {
		if (inView && hasNextPage && !isFetchingNextPage) {
			void fetchNextPage();
		}
	}, [inView, hasNextPage, isFetchingNextPage, fetchNextPage]);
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

				{routinesLoading && <RoutinesSkeleton />}

				{!routinesLoading && routines.length === 0 && !isSearching && (
					<EmptyState />
				)}

				{!routinesLoading && routines.length === 0 && isSearching && (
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
							{totalCount} {totalCount === 1 ? "routine" : "routines"}{" "}
							{isSearching ? "found" : "total"}
						</p>
						<div className="grid gap-4">
							{routines.map((routine) => (
								<RoutinePanel
									key={routine.id}
									routine={routine}
									activeWorkoutNoteId={
										currentSession ? activeNoteId : undefined
									}
									onDeleted={() => heading.current?.focus()}
								/>
							))}
						</div>

						{hasNextPage && (
							<div ref={sentinelRef} className="flex justify-center mt-8">
								{isFetchingNextPage && (
									<Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
								)}
							</div>
						)}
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
