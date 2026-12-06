import { createFileRoute } from "@tanstack/react-router";
import dayjs from "dayjs";
import { CalendarDays, List, Loader2, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { CreateSessionButton } from "@/components/sessions/CreateSession";
import { MonthlyCalendar } from "@/components/sessions/MonthlyCalendar";
import { ResumeSessionButton } from "@/components/sessions/ResumeSessionButton";
import { SessionDetailModal } from "@/components/sessions/SessionDetailModal";
import { SessionSummaryCard } from "@/components/sessions/SessionSummaryCard";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/Select";
import {
	useCurrentSession,
	useSessions,
	useSessionsByDateRange,
	useUnits,
} from "@/hooks";

type LogsView = "calendar" | "list";
type RatingFilter = "all" | "5" | "4+" | "3+" | "unrated";

const RATING_FILTER_OPTIONS: Array<{ value: RatingFilter; label: string }> = [
	{ value: "all", label: "All ratings" },
	{ value: "5", label: "5 stars" },
	{ value: "4+", label: "4+ stars" },
	{ value: "3+", label: "3+ stars" },
	{ value: "unrated", label: "Unrated" },
];

function isRatingFilter(value: string): value is RatingFilter {
	return RATING_FILTER_OPTIONS.some((option) => option.value === value);
}

type FilterableSession = {
	name: string;
	impression: number | null | undefined;
	notes?: string | null | undefined;
};

function matchesRatingFilter(
	impression: number | null | undefined,
	ratingFilter: RatingFilter,
): boolean {
	switch (ratingFilter) {
		case "5":
			return impression === 5;
		case "4+":
			return (impression ?? 0) >= 4;
		case "3+":
			return (impression ?? 0) >= 3;
		case "unrated":
			return impression === null || impression === undefined;
		case "all":
			return true;
	}
}

function filterSessions<T extends FilterableSession>(
	sessions: T[],
	searchQuery: string,
	ratingFilter: RatingFilter,
): T[] {
	const trimmedQuery = searchQuery.trim().toLowerCase();
	return sessions.filter((session) => {
		const matchesSearch =
			trimmedQuery.length === 0 ||
			session.name.toLowerCase().includes(trimmedQuery) ||
			(session.notes ?? "").toLowerCase().includes(trimmedQuery);
		return (
			matchesSearch && matchesRatingFilter(session.impression, ratingFilter)
		);
	});
}

function LoadingSkeleton() {
	return (
		<div className="flex flex-col items-center justify-center py-16">
			<Loader2 className="h-8 w-8 animate-spin text-muted-foreground mb-4" />
			<p className="text-muted-foreground">Loading sessions...</p>
		</div>
	);
}
function EmptyState() {
	return (
		<div className="flex flex-col items-center justify-center py-16 px-4">
			<div className="w-20 h-20 rounded-full bg-linear-to-br from-primary/10 to-accent/20 dark:from-primary/20 dark:to-accent/30 flex items-center justify-center mb-6">
				<CalendarDays className="w-10 h-10 text-primary/70 dark:text-foreground" />
			</div>
			<h3 className="text-xl font-semibold text-foreground mb-2">
				No workout logs yet
			</h3>
			<p className="text-muted-foreground text-center max-w-md mb-6">
				Start your first workout session to begin tracking your fitness journey.
				Log your exercises, track progress, and build consistent habits.
			</p>
			<CreateSessionButton workoutOrigin="/logs" />
		</div>
	);
}
function FilteredEmptyState({ onClear }: { onClear: () => void }) {
	return (
		<div className="flex flex-col items-center justify-center py-16 px-4">
			<div className="w-16 h-16 rounded-full bg-muted/50 flex items-center justify-center mb-4">
				<Search className="w-8 h-8 text-muted-foreground/60" />
			</div>
			<h3 className="text-lg font-medium text-foreground mb-1">
				No sessions found
			</h3>
			<p className="text-muted-foreground text-center text-sm mb-4">
				No workout sessions match your search or rating filter.
			</p>
			<Button type="button" variant="outline" size="sm" onClick={onClear}>
				Clear filters
			</Button>
		</div>
	);
}
function LogsPage() {
	const [view, setView] = useState<LogsView>("calendar");
	const [currentMonth, setCurrentMonth] = useState(() => dayjs());
	const [searchQuery, setSearchQuery] = useState("");
	const [ratingFilter, setRatingFilter] = useState<RatingFilter>("all");
	const [selectedSessionId, setSelectedSessionId] = useState<
		string | undefined
	>(undefined);

	const startOfCalendar = currentMonth.startOf("month").startOf("week");
	const endOfCalendar = currentMonth.endOf("month").endOf("week");
	const { data: calendarSessions, isLoading: calendarLoading } =
		useSessionsByDateRange(startOfCalendar.valueOf(), endOfCalendar.valueOf(), {
			enabled: view === "calendar",
		});
	const { data: allSessions, isLoading: allSessionsLoading } = useSessions({
		enabled: view === "list",
	});
	const { data: currentSession } = useCurrentSession();
	const { data: units, isLoading: unitsLoading } = useUnits();

	const isLoading =
		unitsLoading ||
		(view === "calendar" ? calendarLoading : allSessionsLoading);

	const hasActiveFilters =
		searchQuery.trim().length > 0 || ratingFilter !== "all";
	const clearFilters = () => {
		setSearchQuery("");
		setRatingFilter("all");
	};

	const rawSessionsCount =
		view === "calendar"
			? (calendarSessions?.length ?? 0)
			: (allSessions?.length ?? 0);

	const filteredCalendarSessions = useMemo(
		() =>
			calendarSessions
				? filterSessions(calendarSessions, searchQuery, ratingFilter)
				: [],
		[calendarSessions, searchQuery, ratingFilter],
	);

	const filteredListSessions = useMemo(
		() =>
			allSessions ? filterSessions(allSessions, searchQuery, ratingFilter) : [],
		[allSessions, searchQuery, ratingFilter],
	);

	const sessionsThisMonth = filteredCalendarSessions.filter((session) =>
		dayjs(session.startTime).isSame(currentMonth, "month"),
	).length;

	return (
		<div className="min-h-[calc(100vh-4rem)]">
			<div className="border-b border-border/50 bg-linear-to-b from-accent/5 to-transparent">
				<div className="mx-auto w-full px-4 sm:px-6 lg:px-8 max-w-(--breakpoint-xl) py-8">
					<div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
						<div>
							<h1 className="text-3xl font-bold tracking-tight text-foreground">
								Workout Logs
							</h1>
							<p className="text-muted-foreground mt-1">
								Track your progress and review past sessions
							</p>
						</div>
						<div className="flex flex-wrap items-center gap-3">
							<fieldset
								className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-1"
								aria-label="View mode"
							>
								<Button
									type="button"
									variant={view === "calendar" ? "default" : "ghost"}
									size="sm"
									onClick={() => setView("calendar")}
									aria-pressed={view === "calendar"}
									className="h-8 gap-1.5"
								>
									<CalendarDays className="h-4 w-4" />
									Calendar
								</Button>
								<Button
									type="button"
									variant={view === "list" ? "default" : "ghost"}
									size="sm"
									onClick={() => setView("list")}
									aria-pressed={view === "list"}
									className="h-8 gap-1.5"
								>
									<List className="h-4 w-4" />
									List
								</Button>
							</fieldset>
							{rawSessionsCount > 0 && (
								<CreateSessionButton workoutOrigin="/logs" />
							)}
						</div>
					</div>

					{(rawSessionsCount > 0 || hasActiveFilters) && (
						<div className="mt-6 flex flex-wrap items-center gap-3">
							<div className="relative flex-1 min-w-[200px] max-w-md">
								<Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
								<Input
									type="text"
									placeholder={
										view === "list"
											? "Search sessions by name or notes..."
											: "Search sessions by name..."
									}
									aria-label="Search sessions"
									value={searchQuery}
									onChange={(e) => setSearchQuery(e.target.value)}
									className="pl-10"
								/>
							</div>

							<Select
								value={ratingFilter}
								onValueChange={(value) => {
									if (isRatingFilter(value)) {
										setRatingFilter(value);
									}
								}}
							>
								<SelectTrigger
									className="w-[160px]"
									aria-label="Filter by rating"
								>
									<SelectValue placeholder="All ratings" />
								</SelectTrigger>
								<SelectContent>
									{RATING_FILTER_OPTIONS.map((option) => (
										<SelectItem key={option.value} value={option.value}>
											{option.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>

							{hasActiveFilters && (
								<Button
									type="button"
									variant="ghost"
									size="sm"
									onClick={clearFilters}
									className="h-10 px-3 text-muted-foreground hover:text-foreground"
								>
									<X className="h-4 w-4 mr-1" />
									Clear filters
								</Button>
							)}
						</div>
					)}
				</div>
			</div>

			<div className="mx-auto w-full px-4 sm:px-6 lg:px-8 max-w-(--breakpoint-xl) py-8">
				{currentSession && (
					<div className="mb-8">
						<ResumeSessionButton
							session={currentSession}
							workoutOrigin="/logs"
						/>
					</div>
				)}

				{isLoading && <LoadingSkeleton />}

				{!isLoading &&
					view === "calendar" &&
					calendarSessions &&
					calendarSessions.length === 0 &&
					sessionsThisMonth === 0 &&
					currentMonth.isSame(dayjs(), "month") &&
					!hasActiveFilters && <EmptyState />}

				{!isLoading && view === "calendar" && calendarSessions && units && (
					<>
						<p className="text-sm text-muted-foreground mb-4">
							{sessionsThisMonth}{" "}
							{sessionsThisMonth === 1 ? "session" : "sessions"} in{" "}
							{currentMonth.format("MMMM YYYY")}
							{hasActiveFilters ? " (filtered)" : ""}
						</p>

						{hasActiveFilters && sessionsThisMonth === 0 && (
							<div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/30 px-4 py-3 text-sm">
								<span className="text-muted-foreground">
									No sessions match your filters in{" "}
									{currentMonth.format("MMMM YYYY")}.
								</span>
								<Button
									type="button"
									variant="ghost"
									size="sm"
									onClick={clearFilters}
								>
									Clear filters
								</Button>
							</div>
						)}

						<MonthlyCalendar
							currentMonth={currentMonth}
							sessions={filteredCalendarSessions}
							currentSessionId={currentSession?.id}
							units={units}
							onMonthChange={setCurrentMonth}
						/>
					</>
				)}

				{!isLoading && view === "list" && allSessions && units && (
					<>
						{allSessions.length === 0 && <EmptyState />}

						{allSessions.length > 0 && filteredListSessions.length === 0 && (
							<FilteredEmptyState onClear={clearFilters} />
						)}

						{filteredListSessions.length > 0 && (
							<>
								<p className="text-sm text-muted-foreground mb-4">
									{filteredListSessions.length}{" "}
									{filteredListSessions.length === 1 ? "session" : "sessions"}{" "}
									{hasActiveFilters ? "found" : "total"}
								</p>
								<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
									{filteredListSessions.map((session) => (
										<SessionSummaryCard
											key={session.id}
											session={session}
											isActive={session.id === currentSession?.id}
											onClick={() => setSelectedSessionId(session.id)}
											showEditMenu={false}
										/>
									))}
								</div>
							</>
						)}
					</>
				)}
			</div>

			{units && (
				<SessionDetailModal
					sessionId={selectedSessionId}
					units={units}
					open={Boolean(selectedSessionId)}
					onClose={() => setSelectedSessionId(undefined)}
					isActive={selectedSessionId === currentSession?.id}
				/>
			)}
		</div>
	);
}
export const Route = createFileRoute("/logs")({
	component: LogsPage,
});
export default Route;
