import { createFileRoute } from "@tanstack/react-router";
import { Dumbbell, Loader2, Plus, Search, X } from "lucide-react";
import {
	type JSX,
	type ReactNode,
	type RefCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import { CustomExerciseModal } from "@/components/exercises/custom-exercise-modal";
import { ExerciseCard } from "@/components/exercises/exercise-card";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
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

const ALL_GYMS_VALUE = "all";

const LEVEL_OPTIONS = [
	{ value: "beginner", label: "Beginner" },
	{ value: "intermediate", label: "Intermediate" },
	{ value: "expert", label: "Expert" },
] as const;

type Level = (typeof LEVEL_OPTIONS)[number]["value"];

function isLevel(value: string): value is Level {
	return LEVEL_OPTIONS.some((option) => option.value === value);
}

type FiltersProps = {
	gymId: string | undefined;
	defaultGymId: string | null | undefined;
	gymOptions: Array<{ id: string; name: string }>;
	equipmentId: string | undefined;
	level: Level | undefined;
	categoryId: string | undefined;
	primaryMuscleId: string | undefined;
	equipmentOptions: Array<{ id: string; name: string }>;
	categoryOptions: Array<{ id: string; name: string }>;
	muscleOptions: Array<{ id: string; name: string }>;
	hasFilters: boolean;
	onGymChange: (value: string | undefined) => void;
	onEquipmentChange: (value: string | undefined) => void;
	onLevelChange: (value: Level | undefined) => void;
	onCategoryChange: (value: string | undefined) => void;
	onPrimaryMuscleChange: (value: string | undefined) => void;
	onClearFilters: () => void;
};

function LoadingSkeleton(): JSX.Element {
	return (
		<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
			{[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
				<div
					key={i}
					className="h-48 rounded-xl bg-linear-to-br from-muted/50 to-muted/30 animate-pulse"
				/>
			))}
		</div>
	);
}

function EmptyState(): JSX.Element {
	return (
		<div className="flex flex-col items-center justify-center py-16 px-4">
			<div className="w-20 h-20 rounded-full bg-linear-to-br from-primary/10 to-accent/20 flex items-center justify-center mb-6">
				<Dumbbell className="w-10 h-10 text-primary/60" />
			</div>
			<h3 className="text-xl font-semibold text-foreground mb-2">
				No exercises available
			</h3>
			<p className="text-muted-foreground text-center max-w-md">
				Exercise library is empty. Contact your administrator to seed the
				exercise database.
			</p>
		</div>
	);
}

function NoResults({
	title,
	description,
	showClear,
	onClear,
}: {
	title: string;
	description: ReactNode;
	showClear: boolean;
	onClear: () => void;
}): JSX.Element {
	return (
		<div className="flex flex-col items-center justify-center py-16 px-4">
			<div className="w-16 h-16 rounded-full bg-muted/50 flex items-center justify-center mb-4">
				<Search className="w-8 h-8 text-muted-foreground/60" />
			</div>
			<h3 className="text-lg font-medium text-foreground mb-1">{title}</h3>
			<p className="text-muted-foreground text-center text-sm">{description}</p>
			{showClear && (
				<Button variant="outline" size="sm" onClick={onClear} className="mt-4">
					Clear filters
				</Button>
			)}
		</div>
	);
}

function ExercisesFilters({
	gymId,
	defaultGymId,
	gymOptions,
	equipmentId,
	level,
	categoryId,
	primaryMuscleId,
	equipmentOptions,
	categoryOptions,
	muscleOptions,
	hasFilters,
	onGymChange,
	onEquipmentChange,
	onLevelChange,
	onCategoryChange,
	onPrimaryMuscleChange,
	onClearFilters,
}: FiltersProps): JSX.Element {
	return (
		<div className="mt-4 flex flex-wrap items-center gap-3">
			{gymOptions.length > 0 && (
				<Select
					value={gymId ?? ""}
					onValueChange={(value) =>
						onGymChange(
							value === "" || value === ALL_GYMS_VALUE ? undefined : value,
						)
					}
				>
					<SelectTrigger className="w-[180px]">
						<SelectValue placeholder="Gym" />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value={ALL_GYMS_VALUE}>All Equipment</SelectItem>
						{gymOptions.map((gym) => (
							<SelectItem key={gym.id} value={gym.id}>
								{gym.id === defaultGymId ? `${gym.name} (Default)` : gym.name}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			)}

			<Select
				value={equipmentId ?? ""}
				onValueChange={(value) =>
					onEquipmentChange(value === "" ? undefined : value)
				}
			>
				<SelectTrigger className="w-[150px]">
					<SelectValue placeholder="Equipment" />
				</SelectTrigger>
				<SelectContent>
					{equipmentOptions.map((option) => (
						<SelectItem key={option.id} value={option.id}>
							{option.name}
						</SelectItem>
					))}
				</SelectContent>
			</Select>

			<Select
				value={level ?? ""}
				onValueChange={(value) =>
					onLevelChange(value === "" || !isLevel(value) ? undefined : value)
				}
			>
				<SelectTrigger className="w-[140px]">
					<SelectValue placeholder="Level" />
				</SelectTrigger>
				<SelectContent>
					{LEVEL_OPTIONS.map((option) => (
						<SelectItem key={option.value} value={option.value}>
							{option.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>

			<Select
				value={categoryId ?? ""}
				onValueChange={(value) =>
					onCategoryChange(value === "" ? undefined : value)
				}
			>
				<SelectTrigger className="w-[180px]">
					<SelectValue placeholder="Category" />
				</SelectTrigger>
				<SelectContent>
					{categoryOptions.map((option) => (
						<SelectItem key={option.id} value={option.id}>
							{option.name}
						</SelectItem>
					))}
				</SelectContent>
			</Select>

			<Select
				value={primaryMuscleId ?? ""}
				onValueChange={(value) =>
					onPrimaryMuscleChange(value === "" ? undefined : value)
				}
			>
				<SelectTrigger className="w-[150px]">
					<SelectValue placeholder="Muscle" />
				</SelectTrigger>
				<SelectContent>
					{muscleOptions.map((option) => (
						<SelectItem key={option.id} value={option.id}>
							{option.name}
						</SelectItem>
					))}
				</SelectContent>
			</Select>

			{hasFilters && (
				<Button
					variant="ghost"
					size="sm"
					onClick={onClearFilters}
					className="h-10 px-3 text-muted-foreground hover:text-foreground"
				>
					<X className="h-4 w-4 mr-1" />
					Clear filters
				</Button>
			)}
		</div>
	);
}

function getResultsSuffix(isSearching: boolean, hasFilters: boolean): string {
	if (isSearching || hasFilters) {
		return "found";
	}
	return "total";
}

function ExercisesBody({
	isLoading,
	exercises,
	isSearching,
	hasFilters,
	searchQuery,
	hasNextPage,
	isFetchingNextPage,
	sentinelRef,
	onClearFilters,
}: {
	isLoading: boolean;
	exercises: ExerciseWithImageUrl[];
	isSearching: boolean;
	hasFilters: boolean;
	searchQuery: string;
	hasNextPage: boolean;
	isFetchingNextPage: boolean;
	sentinelRef: RefCallback<HTMLElement>;
	onClearFilters: () => void;
}): JSX.Element {
	if (isLoading) {
		return <LoadingSkeleton />;
	}

	if (exercises.length === 0) {
		if (isSearching) {
			return (
				<NoResults
					title="No exercises found"
					description={
						<>
							No exercises match &quot;{searchQuery}&quot;
							{hasFilters && " with the selected filters"}
						</>
					}
					showClear={hasFilters}
					onClear={onClearFilters}
				/>
			);
		}

		if (hasFilters) {
			return (
				<NoResults
					title="No exercises found"
					description="No exercises match your selected filters"
					showClear
					onClear={onClearFilters}
				/>
			);
		}

		return <EmptyState />;
	}

	const listCount = exercises.length;
	const suffix = getResultsSuffix(isSearching, hasFilters);

	return (
		<>
			<p className="text-sm text-muted-foreground mb-6">
				{listCount} {listCount === 1 ? "exercise" : "exercises"} {suffix}
			</p>

			<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
				{exercises.map((exercise) => (
					<ExerciseCard key={exercise.id} exercise={exercise} />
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
	);
}

function ExercisesContent(): JSX.Element {
	const { isAuthenticated } = useAuth();
	const [showCreateModal, setShowCreateModal] = useState(false);
	const [searchQuery, setSearchQuery] = useState("");
	const [selectedGymId, setSelectedGymId] = useState<string | undefined>(
		undefined,
	);
	const [equipmentId, setEquipmentId] = useState<string | undefined>(undefined);
	const [level, setLevel] = useState<Level | undefined>(undefined);
	const [categoryId, setCategoryId] = useState<string | undefined>(undefined);
	const [primaryMuscleId, setPrimaryMuscleId] = useState<string | undefined>(
		undefined,
	);

	const { data: userGyms = [] } = useGyms({ enabled: isAuthenticated });
	const { data: profile } = useUserProfile({ enabled: isAuthenticated });
	const { data: selectedGym } = useGym(
		isAuthenticated ? selectedGymId : undefined,
	);
	const { data: equipmentOptions = [] } = useEquipment();
	const { data: categoryOptions = [] } = useCategories();
	const { data: muscleOptions = [] } = useMuscleGroups();

	const hasFilters =
		selectedGymId !== undefined ||
		equipmentId !== undefined ||
		level !== undefined ||
		categoryId !== undefined ||
		primaryMuscleId !== undefined;
	const trimmedSearch = searchQuery.trim();
	const isSearching = trimmedSearch.length > 0;
	const equipmentIds = selectedGymId ? selectedGym?.equipmentIds : undefined;

	const filterArgs = useMemo(
		() => ({
			search: isSearching ? trimmedSearch : undefined,
			equipmentId,
			equipmentIds,
			level,
			categoryId,
			primaryMuscleId,
		}),
		[
			categoryId,
			equipmentId,
			equipmentIds,
			isSearching,
			level,
			primaryMuscleId,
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

	const exercises = useMemo(() => {
		if (!exercisesData?.pages) {
			return [];
		}
		return exercisesData.pages.flatMap((page) => page.page);
	}, [exercisesData]);

	const { ref: sentinelRef, inView } = useInView();

	const clearFilters = () => {
		setSelectedGymId(undefined);
		setEquipmentId(undefined);
		setLevel(undefined);
		setCategoryId(undefined);
		setPrimaryMuscleId(undefined);
	};

	useEffect(() => {
		if (inView && hasNextPage && !isFetchingNextPage) {
			void fetchNextPage();
		}
	}, [fetchNextPage, hasNextPage, inView, isFetchingNextPage]);

	return (
		<div className="min-h-[calc(100vh-4rem)]">
			<div className="border-b border-border/50 bg-linear-to-b from-accent/5 to-transparent">
				<div className="mx-auto w-full px-4 sm:px-6 lg:px-8 max-w-(--breakpoint-xl) py-8">
					<div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
						<div>
							<h1 className="text-3xl font-bold tracking-tight text-foreground">
								Exercises
							</h1>
							<p className="text-muted-foreground mt-1">
								Browse and discover exercises for your workouts
							</p>
						</div>
						{isAuthenticated && (
							<Button onClick={() => setShowCreateModal(true)}>
								<Plus className="h-4 w-4 mr-2" />
								New Exercise
							</Button>
						)}
					</div>

					<div className="relative mt-6 max-w-md">
						<Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
						<Input
							type="text"
							placeholder="Search exercises by name..."
							value={searchQuery}
							onChange={(event) => setSearchQuery(event.target.value)}
							className="pl-10"
						/>
					</div>

					<ExercisesFilters
						gymId={selectedGymId}
						defaultGymId={profile?.defaultGymId}
						gymOptions={userGyms}
						equipmentId={equipmentId}
						level={level}
						categoryId={categoryId}
						primaryMuscleId={primaryMuscleId}
						equipmentOptions={equipmentOptions}
						categoryOptions={categoryOptions}
						muscleOptions={muscleOptions}
						hasFilters={hasFilters}
						onGymChange={setSelectedGymId}
						onEquipmentChange={setEquipmentId}
						onLevelChange={setLevel}
						onCategoryChange={setCategoryId}
						onPrimaryMuscleChange={setPrimaryMuscleId}
						onClearFilters={clearFilters}
					/>
				</div>
			</div>

			<div className="mx-auto w-full px-4 sm:px-6 lg:px-8 max-w-(--breakpoint-xl) py-8">
				<ExercisesBody
					isLoading={isLoading}
					exercises={exercises}
					isSearching={isSearching}
					hasFilters={hasFilters}
					searchQuery={searchQuery}
					hasNextPage={Boolean(hasNextPage)}
					isFetchingNextPage={isFetchingNextPage}
					sentinelRef={sentinelRef}
					onClearFilters={clearFilters}
				/>
			</div>

			<CustomExerciseModal
				open={showCreateModal}
				onClose={() => setShowCreateModal(false)}
			/>
		</div>
	);
}

function ExercisesPage(): JSX.Element {
	return <ExercisesContent />;
}

export const Route = createFileRoute("/exercises")({
	component: ExercisesPage,
});

export default Route;
