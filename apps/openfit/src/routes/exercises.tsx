import { createFileRoute } from "@tanstack/react-router";
import { Dumbbell, Loader2, Plus, Search, X } from "lucide-react";
import {
	type JSX,
	type RefCallback,
	type RefObject,
	useMemo,
	useRef,
	useState,
} from "react";
import { SessionCheckFeedback } from "@/components/auth/SessionCheckFeedback";
import { CustomExerciseModal } from "@/components/exercises/CustomExerciseModal";
import { ExerciseDetailModal } from "@/components/exercises/ExerciseDetailModal";
import {
	AppliedFilters,
	appliedFilters,
	type ExerciseFilterOptions,
	type ExerciseFilterValues,
	FilterFields,
	type FilterKey,
	FilterSheet,
	FiltersButton,
} from "@/components/exercises/ExerciseFilters";
import {
	ExerciseRow,
	type ExerciseView,
	exerciseSummary,
} from "@/components/exercises/ExerciseRow";
import { GymEquipmentFeedback } from "@/components/exercises/GymEquipmentFeedback";
import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { RetryFeedback } from "@/components/ui/RetryFeedback";
import type { ExerciseLevel } from "@/db/schema/exercises";
import {
	useCategories,
	useEquipment,
	useExercises,
	useGyms,
	useInView,
	useMuscleGroups,
	useUserProfile,
} from "@/hooks";
import { useGymEquipmentFilter } from "@/hooks/use-gym-equipment-filter";
import {
	hasFailedWithoutData,
	type InlineRetryState,
	useInlineRetry,
} from "@/hooks/use-inline-retry";
import { useNextPage } from "@/hooks/use-next-page";
import type { ExerciseSummary } from "@/lib/types";

function isLevel(value: string | undefined): value is ExerciseLevel {
	return value === "beginner" || value === "intermediate" || value === "expert";
}

function LoadingRows(): JSX.Element {
	return (
		<div
			role="status"
			aria-label="Loading exercises"
			className="divide-y rounded-raised border bg-card"
		>
			{[1, 2, 3, 4, 5, 6].map((i) => (
				<div key={i} className="flex items-center gap-3 px-3 py-3">
					<div className="size-10 shrink-0 rounded-inset bg-muted animate-pulse sm:size-12" />
					<div className="grid flex-1 gap-2">
						<div className="h-4 w-1/2 rounded bg-muted animate-pulse" />
						<div className="h-3 w-1/3 rounded bg-muted/70 animate-pulse" />
					</div>
				</div>
			))}
		</div>
	);
}

function EmptyLibrary(): JSX.Element {
	return (
		<div className="flex flex-col items-center justify-center rounded-raised border bg-card px-4 py-16 text-center">
			<div className="mb-4 flex size-16 items-center justify-center rounded-full bg-primary/10 dark:bg-foreground/10">
				<Dumbbell
					aria-hidden="true"
					className="size-8 text-primary dark:text-foreground"
				/>
			</div>
			<h2 className="mb-1 text-xl font-semibold">No exercises available</h2>
			<p className="max-w-md text-muted-foreground">
				Exercise library is empty. Contact your administrator to seed the
				exercise database.
			</p>
		</div>
	);
}

function NoMatches({
	search,
	hasFilters,
	onClearSearch,
	onClearFilters,
}: {
	search: string;
	hasFilters: boolean;
	onClearSearch: () => void;
	onClearFilters: () => void;
}): JSX.Element {
	return (
		<div className="flex flex-col items-center justify-center rounded-raised border bg-card px-4 py-12 text-center">
			<Search
				aria-hidden="true"
				className="mb-3 size-8 text-muted-foreground"
			/>
			<h2 className="mb-1 text-lg font-semibold">No matching exercises</h2>
			<p className="text-sm text-muted-foreground">
				{search
					? `No exercises match “${search}”${hasFilters ? " with these filters" : ""}.`
					: "No exercises match these filters."}
			</p>
			<div className="mt-4 flex flex-wrap justify-center gap-2">
				{search ? (
					<Button type="button" variant="outline" onClick={onClearSearch}>
						Clear search
					</Button>
				) : null}
				{hasFilters ? (
					<Button type="button" variant="outline" onClick={onClearFilters}>
						Clear filters
					</Button>
				) : null}
			</div>
		</div>
	);
}

/** Loaded rows are a page of the catalog, so never present them as its total. */
function resultHeading(
	count: number,
	hasMore: boolean,
	moreFailed: boolean,
): string {
	const noun = count === 1 ? "exercise" : "exercises";
	if (!hasMore) return `${count} ${noun}`;
	return moreFailed
		? `${count} ${noun} shown`
		: `${count} ${noun} shown, more load as you scroll`;
}

function ExercisesContent(): JSX.Element {
	const { isAuthenticated } = useAuth();
	const searchRef = useRef<HTMLInputElement>(null);
	const deletedFocusRef = useRef<HTMLElement | null>(null);
	const [showCreateModal, setShowCreateModal] = useState(false);
	const [showFilterSheet, setShowFilterSheet] = useState(false);
	const [searchQuery, setSearchQuery] = useState("");
	const [filters, setFilters] = useState<ExerciseFilterValues>({});
	const [detail, setDetail] = useState<{
		exercise: ExerciseSummary;
		view: ExerciseView;
		key: number;
	}>();
	const [detailOpen, setDetailOpen] = useState(false);

	// biome-ignore lint/plugin: the Gym filter is not offered
	const { data: userGyms = [] } = useGyms({ enabled: isAuthenticated });
	// biome-ignore lint/plugin: the default gym is not marked "(Default)" in the Gym filter
	const { data: profile } = useUserProfile({ enabled: isAuthenticated });
	const gymId = isAuthenticated ? filters.gymId : undefined;
	const equipmentFilter = useGymEquipmentFilter(gymId, searchRef);
	const { equipmentIds, awaitingEquipment } = equipmentFilter;
	// Shown in place of the results, until a retry has settled
	const recoveringEquipment =
		equipmentFilter.failed || equipmentFilter.retrying;
	// biome-ignore lint/plugin: the Equipment filter has no choices and rows leave out the equipment name
	const { data: equipmentOptions = [] } = useEquipment();
	// biome-ignore lint/plugin: the Category filter has no choices
	const { data: categoryOptions = [] } = useCategories();
	// biome-ignore lint/plugin: the Muscle filter has no choices and rows leave out the muscle name
	const { data: muscleOptions = [] } = useMuscleGroups();

	const filterOptions: ExerciseFilterOptions = {
		gyms: isAuthenticated ? userGyms : [],
		defaultGymId: profile?.defaultGymId,
		equipment: equipmentOptions,
		muscles: muscleOptions,
		categories: categoryOptions,
	};
	const applied = appliedFilters(filters, filterOptions);
	const hasFilters = applied.length > 0;
	const trimmedSearch = searchQuery.trim();
	const isSearching = trimmedSearch.length > 0;
	const level = isLevel(filters.level) ? filters.level : undefined;

	const filterArgs = useMemo(
		() => ({
			search: isSearching ? trimmedSearch : undefined,
			equipmentId: filters.equipmentId,
			equipmentIds,
			level,
			categoryId: filters.categoryId,
			primaryMuscleId: filters.primaryMuscleId,
		}),
		[
			equipmentIds,
			filters.categoryId,
			filters.equipmentId,
			filters.primaryMuscleId,
			isSearching,
			level,
			trimmedSearch,
		],
	);

	const exerciseList = useExercises(filterArgs, {
		enabled: !awaitingEquipment,
	});
	const {
		data: exercisesData,
		isPending: isPendingExercises,
		hasNextPage: queryHasNextPage,
		isFetchingNextPage,
	} = exerciseList;
	// Changes with the list on show. A gym whose equipment is loading leaves the
	// filter args unchanged
	const listKey = JSON.stringify([gymId, filterArgs]);
	// A list that has loaded stays on screen when a later request fails
	const listRetry = useInlineRetry({
		// Until the equipment is known, the list is not the one to ask for
		failed: !awaitingEquipment && hasFailedWithoutData(exerciseList),
		ready: exercisesData !== undefined,
		isFetching: exerciseList.isFetching,
		refetch: exerciseList.refetch,
		focusRef: searchRef,
		resetKey: listKey,
	});
	// Shown in place of the results, until a retry has settled
	const recoveringList = listRetry.failed || listRetry.retrying;

	// Without the gym's equipment, anything cached for these filters is unfiltered
	const exercises = useMemo(
		() =>
			awaitingEquipment
				? []
				: (exercisesData?.pages.flatMap((page) => page.page) ?? []),
		[awaitingEquipment, exercisesData],
	);
	const notListed = recoveringEquipment || recoveringList;
	const hasNextPage = !awaitingEquipment && Boolean(queryHasNextPage);
	const isLoading = awaitingEquipment || isPendingExercises;

	const { ref: sentinelRef, inView } = useInView();

	const listRef = useRef<HTMLUListElement>(null);
	const nextPageRetry = useNextPage({
		query: exerciseList,
		hasNextPage,
		inView,
		listKey,
		listRef,
	});

	const nameOf = (
		options: { id: string; name: string }[],
		id?: string | null,
	) => (id ? options.find((option) => option.id === id)?.name : undefined);

	const focusSearch = () => searchRef.current?.focus({ preventScroll: true });
	const setFilter = (key: FilterKey, value: string | undefined) =>
		setFilters((current) => ({ ...current, [key]: value }));
	const removeFilter = (key: FilterKey, index: number) => {
		const remaining = applied.filter((filter) => filter.key !== key);
		setFilter(key, undefined);
		const next = remaining[index] ?? remaining[index - 1];
		// Keep focus on the next chip, or move it to search once none remain.
		requestAnimationFrame(() => {
			const chip = next
				? document.querySelector<HTMLElement>(
						`[data-applied-filter="${next.key}"]`,
					)
				: undefined;
			if (chip) chip.focus();
			else focusSearch();
		});
	};
	const clearFilters = () => {
		setFilters({});
		focusSearch();
	};
	const clearSearch = () => {
		setSearchQuery("");
		focusSearch();
	};

	const openDetail = (exercise: ExerciseSummary, view: ExerciseView) => {
		deletedFocusRef.current = null;
		setDetail((current) => ({
			exercise,
			view,
			key: (current?.key ?? 0) + 1,
		}));
		setDetailOpen(true);
	};

	return (
		<div className="min-h-[calc(100vh-4rem)]">
			<div className="mx-auto w-full max-w-(--breakpoint-xl) px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
				<header className="mb-5 flex flex-wrap items-end justify-between gap-3">
					<div>
						<p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
							Movement library
						</p>
						<h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
							Exercises
						</h1>
						<p className="mt-1 text-muted-foreground">
							Find an exercise for your next workout.
						</p>
					</div>
					{isAuthenticated && (
						<Button
							type="button"
							variant="outline"
							onClick={(event) => {
								// WebKit does not focus a clicked button; focus returns to the opener.
								event.currentTarget.focus({ preventScroll: true });
								setShowCreateModal(true);
							}}
						>
							<Plus aria-hidden="true" />
							New exercise
						</Button>
					)}
				</header>

				<SessionCheckFeedback
					focusRef={searchRef}
					className="has-[p:not(:empty)]:mb-4"
				/>

				<div className="mb-4 flex items-center gap-2">
					<div className="relative min-w-0 flex-1 md:max-w-xl">
						<label htmlFor="exercise-search" className="sr-only">
							Search exercises
						</label>
						<Search
							aria-hidden="true"
							className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
						/>
						<Input
							ref={searchRef}
							id="exercise-search"
							type="search"
							autoComplete="off"
							placeholder="Search by name…"
							value={searchQuery}
							onChange={(event) => setSearchQuery(event.target.value)}
							className="h-11 pr-12 pl-10 [&::-webkit-search-cancel-button]:hidden"
						/>
						{searchQuery ? (
							<Button
								type="button"
								variant="ghost"
								size="icon"
								aria-label="Clear search"
								onClick={clearSearch}
								className="absolute inset-y-0 right-0 h-11 w-11"
							>
								<X aria-hidden="true" />
							</Button>
						) : null}
					</div>
					<div className="md:hidden">
						<FiltersButton
							count={applied.length}
							onOpen={() => setShowFilterSheet(true)}
							className="h-11"
						/>
					</div>
				</div>

				<div className="grid gap-5 md:grid-cols-[14rem_minmax(0,1fr)]">
					<aside
						aria-labelledby="exercise-filters-heading"
						className="hidden self-start rounded-raised border bg-card p-4 md:grid md:gap-3"
					>
						<h2 id="exercise-filters-heading" className="font-semibold">
							Filters
						</h2>
						<FilterFields
							values={filters}
							options={filterOptions}
							onChange={setFilter}
						/>
					</aside>

					<section
						aria-labelledby="exercise-results-heading"
						className="min-w-0"
					>
						<div className="mb-3 grid gap-3">
							<AppliedFilters
								filters={applied}
								onRemove={removeFilter}
								onClear={clearFilters}
							/>
							<h2
								id="exercise-results-heading"
								aria-live="polite"
								// Without rows, the empty or no-match state carries the visible message.
								className={
									notListed || (!isLoading && exercises.length === 0)
										? "sr-only"
										: "text-sm font-semibold text-muted-foreground"
								}
							>
								{notListed
									? "Exercises not listed"
									: isLoading
										? "Loading exercises"
										: resultHeading(
												exercises.length,
												hasNextPage,
												nextPageRetry.failed || nextPageRetry.retrying,
											)}
							</h2>
						</div>
						{recoveringEquipment ? (
							<GymEquipmentFeedback filter={equipmentFilter} />
						) : (
							<>
								<RetryFeedback
									state={listRetry}
									errorText="Could not load exercises."
									loadingText="Loading exercises…"
									label="Retry loading exercises"
								/>
								{recoveringList ? null : (
									<ExercisesBody
										isLoading={isLoading}
										exercises={exercises}
										search={trimmedSearch}
										hasFilters={hasFilters}
										hasNextPage={hasNextPage}
										isFetchingNextPage={isFetchingNextPage}
										sentinelRef={sentinelRef}
										listRef={listRef}
										nextPageRetry={nextPageRetry}
										showHistory={isAuthenticated}
										summary={(exercise) =>
											exerciseSummary(exercise, {
												muscle: nameOf(
													muscleOptions,
													exercise.primaryMuscleIds[0],
												),
												equipment: nameOf(
													equipmentOptions,
													exercise.equipmentId,
												),
											})
										}
										onOpen={openDetail}
										onClearSearch={clearSearch}
										onClearFilters={clearFilters}
									/>
								)}
							</>
						)}
					</section>
				</div>
			</div>

			<FilterSheet
				open={showFilterSheet}
				values={filters}
				options={filterOptions}
				onClose={() => setShowFilterSheet(false)}
				onApply={(values) => {
					setFilters(values);
					setShowFilterSheet(false);
				}}
			/>

			{detail ? (
				<ExerciseDetailModal
					key={detail.key}
					exercise={detail.exercise}
					initialView={detail.view}
					open={detailOpen}
					returnFocusRef={deletedFocusRef}
					onDeleted={() => {
						// The deleted row disappears, so land on search instead.
						deletedFocusRef.current = searchRef.current;
					}}
					onClose={() => setDetailOpen(false)}
				/>
			) : null}

			<CustomExerciseModal
				open={showCreateModal}
				onClose={() => setShowCreateModal(false)}
			/>
		</div>
	);
}

function ExercisesBody({
	isLoading,
	exercises,
	search,
	hasFilters,
	hasNextPage,
	isFetchingNextPage,
	sentinelRef,
	listRef,
	nextPageRetry,
	showHistory,
	summary,
	onOpen,
	onClearSearch,
	onClearFilters,
}: {
	isLoading: boolean;
	exercises: ExerciseSummary[];
	search: string;
	hasFilters: boolean;
	hasNextPage: boolean;
	isFetchingNextPage: boolean;
	sentinelRef: RefCallback<HTMLElement>;
	listRef: RefObject<HTMLUListElement | null>;
	nextPageRetry: InlineRetryState;
	showHistory: boolean;
	summary: (exercise: ExerciseSummary) => string;
	onOpen: (exercise: ExerciseSummary, view: ExerciseView) => void;
	onClearSearch: () => void;
	onClearFilters: () => void;
}): JSX.Element {
	if (isLoading) {
		return <LoadingRows />;
	}
	if (exercises.length === 0) {
		return search || hasFilters ? (
			<NoMatches
				search={search}
				hasFilters={hasFilters}
				onClearSearch={onClearSearch}
				onClearFilters={onClearFilters}
			/>
		) : (
			<EmptyLibrary />
		);
	}
	return (
		<>
			<ul
				ref={listRef}
				aria-label="Exercises"
				className="divide-y rounded-raised border bg-card"
			>
				{exercises.map((exercise) => (
					<ExerciseRow
						key={exercise.id}
						exercise={exercise}
						summary={summary(exercise)}
						showHistory={showHistory}
						onOpen={(view) => onOpen(exercise, view)}
					/>
				))}
			</ul>
			{hasNextPage && (
				<div ref={sentinelRef} className="mt-6 flex justify-center">
					{isFetchingNextPage && !nextPageRetry.retrying && (
						<Loader2
							role="status"
							aria-label="Loading more exercises"
							className="size-6 animate-spin text-muted-foreground"
						/>
					)}
				</div>
			)}
			{/* Outside the sentinel, so Retry outlasts the last page arriving */}
			<div className="has-[p:not(:empty)]:mt-4">
				<RetryFeedback
					state={nextPageRetry}
					errorText="Could not load more exercises."
					loadingText="Loading more exercises…"
					label="Retry loading more exercises"
				/>
			</div>
		</>
	);
}

function ExercisesPage(): JSX.Element {
	return <ExercisesContent />;
}

export const Route = createFileRoute("/exercises")({
	component: ExercisesPage,
});

export default Route;
