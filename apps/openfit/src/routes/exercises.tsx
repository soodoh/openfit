import { createFileRoute } from "@tanstack/react-router";
import { Dumbbell, Loader2, Plus, Search, X } from "lucide-react";
import {
	type JSX,
	type RefCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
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
import { ProtoContactSheet } from "@/components/exercises/prototype/PrototypeArt";
import { PrototypeSwitcher } from "@/components/exercises/prototype/PrototypeSwitcher";
import {
	framesOf,
	isMove,
	MOVE_NAMES,
	useProto,
} from "@/components/exercises/prototype/prototype-state";
import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type { ExerciseLevel } from "@/db/schema/exercises";
import {
	useCategories,
	useEquipment,
	useExercises,
	useGym,
	useGyms,
	useInView,
	useMuscleGroups,
	useUserProfile,
} from "@/hooks";
import type { ExerciseWithImageUrl } from "@/lib/types";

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
function resultHeading(count: number, hasMore: boolean): string {
	const noun = count === 1 ? "exercise" : "exercises";
	return hasMore
		? `${count} ${noun} shown, more load as you scroll`
		: `${count} ${noun}`;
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
		exercise: ExerciseWithImageUrl;
		view: ExerciseView;
		key: number;
	}>();
	const [detailOpen, setDetailOpen] = useState(false);

	const { data: userGyms = [] } = useGyms({ enabled: isAuthenticated });
	const { data: profile } = useUserProfile({ enabled: isAuthenticated });
	const gymId = isAuthenticated ? filters.gymId : undefined;
	const { data: selectedGym } = useGym(gymId);
	const { data: equipmentOptions = [] } = useEquipment();
	const { data: categoryOptions = [] } = useCategories();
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
	const equipmentIds = gymId ? selectedGym?.equipmentIds : undefined;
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

	const {
		data: exercisesData,
		isLoading,
		fetchNextPage,
		hasNextPage,
		isFetchingNextPage,
	} = useExercises(filterArgs);

	// PROTOTYPE #167: with ?variant= set, show only the six sample movements.
	const proto = useProto();
	const samples = MOVE_NAMES.map((name) => {
		// biome-ignore lint/correctness/useHookAtTopLevel: constant-length list
		const { data } = useExercises({ search: name });
		return data?.pages
			.flatMap((page) => page.page)
			.find((e) => e.name === name);
	}).filter((e) => e !== undefined);
	const listed = useMemo(
		() => exercisesData?.pages.flatMap((page) => page.page) ?? [],
		[exercisesData],
	);
	const dir = proto.variant?.dir;
	const exercises = dir
		? samples.filter((e) => isMove(e.name) && framesOf(dir, e.name).length > 0)
		: listed;

	const { ref: sentinelRef, inView } = useInView();

	useEffect(() => {
		if (inView && hasNextPage && !isFetchingNextPage) {
			void fetchNextPage();
		}
	}, [fetchNextPage, hasNextPage, inView, isFetchingNextPage]);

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

	const openDetail = (exercise: ExerciseWithImageUrl, view: ExerciseView) => {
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
									!isLoading && exercises.length === 0
										? "sr-only"
										: "text-sm font-semibold text-muted-foreground"
								}
							>
								{isLoading
									? "Loading exercises"
									: resultHeading(exercises.length, Boolean(hasNextPage))}
							</h2>
						</div>
						<ExercisesBody
							isLoading={isLoading}
							exercises={exercises}
							search={trimmedSearch}
							hasFilters={hasFilters}
							hasNextPage={Boolean(hasNextPage) && !proto.variant}
							isFetchingNextPage={isFetchingNextPage}
							sentinelRef={sentinelRef}
							showHistory={isAuthenticated}
							summary={(exercise) =>
								exerciseSummary(exercise.level, {
									muscle: nameOf(muscleOptions, exercise.primaryMuscleIds?.[0]),
									equipment: nameOf(equipmentOptions, exercise.equipmentId),
								})
							}
							onOpen={openDetail}
							onClearSearch={clearSearch}
							onClearFilters={clearFilters}
						/>
					</section>
				</div>
			</div>

			<div className="mx-auto w-full max-w-(--breakpoint-xl) px-4 sm:px-6 lg:px-8">
				<ProtoContactSheet names={MOVE_NAMES} />
			</div>
			{proto.variant ? <PrototypeSwitcher /> : null}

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
	showHistory,
	summary,
	onOpen,
	onClearSearch,
	onClearFilters,
}: {
	isLoading: boolean;
	exercises: ExerciseWithImageUrl[];
	search: string;
	hasFilters: boolean;
	hasNextPage: boolean;
	isFetchingNextPage: boolean;
	sentinelRef: RefCallback<HTMLElement>;
	showHistory: boolean;
	summary: (exercise: ExerciseWithImageUrl) => string;
	onOpen: (exercise: ExerciseWithImageUrl, view: ExerciseView) => void;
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
					{isFetchingNextPage && (
						<Loader2
							role="status"
							aria-label="Loading more exercises"
							className="size-6 animate-spin text-muted-foreground"
						/>
					)}
				</div>
			)}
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
