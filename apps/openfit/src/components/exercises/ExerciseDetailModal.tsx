import { Image } from "@unpic/react";
import { Dumbbell, Pencil, Trash2 } from "lucide-react";
import {
	type ReactNode,
	type RefObject,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { SessionCheckFeedback } from "@/components/auth/SessionCheckFeedback";
import { useAuth } from "@/components/providers/AuthProvider";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
	Carousel,
	CarouselContent,
	CarouselDots,
	CarouselItem,
	CarouselNext,
	CarouselPrevious,
} from "@/components/ui/Carousel";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import { RetryFeedback } from "@/components/ui/RetryFeedback";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { useExercise, useExerciseHistory } from "@/hooks";
import { hasFailedWithoutData, useInlineRetry } from "@/hooks/use-inline-retry";
import { toast } from "@/lib/toast";
import { useExerciseLookups } from "@/lib/use-exercise-lookups";
import { DeleteExerciseConfirmation } from "./DeleteExerciseConfirmation";
import { ExerciseForm } from "./ExerciseForm";
import { ExerciseHistoryTab } from "./ExerciseHistoryTab";
import { formatDisplayName } from "./exercise-format";
import { useFailedImageUrls } from "./use-failed-image-urls";

type MinimalExercise = {
	id: string;
	name: string;
	imageUrl?: string | null | undefined;
};
type View = "overview" | "history";
type Task = "edit" | "delete";

function isView(value: string): value is View {
	return value === "overview" || value === "history";
}

function ExerciseGallery({
	imageUrls,
	displayName,
	onImageError,
}: {
	imageUrls: string[];
	displayName: string;
	onImageError: (url: string) => void;
}): ReactNode {
	if (imageUrls.length === 0) {
		return null;
	}
	const hasMultipleImages = imageUrls.length > 1;
	return (
		<Carousel key={imageUrls.length} className="w-full">
			<div className="relative">
				<CarouselContent className="ml-0">
					{imageUrls.map((url, index) => (
						<CarouselItem key={url} className="pl-0">
							<div className="relative aspect-video overflow-hidden rounded-inset bg-muted">
								<Image
									src={url}
									alt={`${displayName} - image ${index + 1}`}
									layout="fullWidth"
									aspectRatio={16 / 9}
									className="object-contain"
									onError={() => onImageError(url)}
								/>
							</div>
						</CarouselItem>
					))}
				</CarouselContent>
				{hasMultipleImages && (
					<>
						<CarouselPrevious className="left-2 border-0 bg-background/80 shadow-md hover:bg-background" />
						<CarouselNext className="right-2 border-0 bg-background/80 shadow-md hover:bg-background" />
					</>
				)}
			</div>
			{hasMultipleImages && <CarouselDots className="mt-3" />}
		</Carousel>
	);
}

function ExerciseFacts({
	facts,
}: {
	facts: Array<[label: string, value: string | null | undefined]>;
}): ReactNode {
	const shown = facts.filter(
		(fact): fact is [string, string] =>
			typeof fact[1] === "string" && fact[1] !== "",
	);
	if (shown.length === 0) return null;
	return (
		<dl className="grid grid-cols-2 gap-2">
			{shown.map(([label, value]) => (
				<div key={label} className="rounded-inset bg-muted/50 px-3 py-2">
					<dt className="text-xs text-muted-foreground">{label}</dt>
					<dd className="text-sm font-medium">{formatDisplayName(value)}</dd>
				</div>
			))}
		</dl>
	);
}

function MuscleList({
	title,
	names,
	variant,
}: {
	title: string;
	names: string[];
	variant: "default" | "secondary";
}): ReactNode {
	if (names.length === 0) return null;
	return (
		<section className="space-y-2">
			<h3 className="text-sm font-semibold">{title}</h3>
			<div className="flex flex-wrap gap-2">
				{names.map((muscle) => (
					<Badge key={muscle} variant={variant} className="text-xs">
						{formatDisplayName(muscle)}
					</Badge>
				))}
			</div>
		</section>
	);
}

function ExerciseInstructions({
	instructions,
}: {
	instructions: string[];
}): ReactNode {
	if (instructions.length === 0) return null;
	return (
		<section className="space-y-3">
			<h3 className="text-sm font-semibold">Instructions</h3>
			<ol className="space-y-2">
				{instructions.map((instruction, index) => (
					<li key={instruction} className="flex gap-3 text-sm">
						<span
							aria-hidden="true"
							className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-medium text-primary tempo-numeric dark:bg-foreground/10 dark:text-foreground"
						>
							{index + 1}
						</span>
						<span className="pt-0.5 text-muted-foreground">{instruction}</span>
					</li>
				))}
			</ol>
		</section>
	);
}

type DetailProps = {
	exercise: MinimalExercise;
	open: boolean;
	onClose: () => void;
	/** Which tab a signed-in user lands on; guests always see Overview. */
	initialView?: View;
	/** Focus target after close when the opener should not get focus back (e.g. after delete). */
	returnFocusRef?: RefObject<HTMLElement | null>;
	onDeleted?: () => void;
};

function ExerciseDialog({
	exercise: exerciseProp,
	open,
	onClose,
	initialView = "overview",
	returnFocusRef,
	onDeleted,
}: DetailProps): ReactNode {
	const { isAuthenticated } = useAuth();
	const [view, setView] = useState<View>(initialView);
	const [task, setTask] = useState<Task>();
	const [taskBusy, setTaskBusy] = useState(false);
	const [status, setStatus] = useState<string>();
	const [focusAfterTask, setFocusAfterTask] = useState<Task>();
	const editRef = useRef<HTMLButtonElement>(null);
	const deleteRef = useRef<HTMLButtonElement>(null);
	const overviewRef = useRef<HTMLDivElement>(null);
	const selectedTabRef = useRef<HTMLButtonElement>(null);

	const detail = useExercise(open ? exerciseProp.id : undefined);
	const detailRetry = useInlineRetry({
		failed: hasFailedWithoutData(detail),
		// A missing exercise loads successfully with no data
		ready: detail.dataUpdatedAt > 0,
		isFetching: detail.isFetching,
		refetch: detail.refetch,
		focusRef: overviewRef,
	});
	const historyQuery = useExerciseHistory(open ? exerciseProp.id : undefined, {
		enabled: open && isAuthenticated && view === "history",
	});
	const exercise = detail.data;
	const displayName = exercise?.name ?? exerciseProp.name;
	const { hasFailed, markFailed } = useFailedImageUrls();
	const imageUrls = useMemo(
		() =>
			(exercise?.imageUrls ?? []).filter(
				(url) => url.length > 0 && !hasFailed(url),
			),
		[exercise?.imageUrls, hasFailed],
	);
	const thumbnail = [imageUrls[0], exerciseProp.imageUrl].find(
		(url): url is string => Boolean(url) && !hasFailed(url),
	);

	const { getEquipmentName, getMuscleGroupNames, getCategoryName } =
		useExerciseLookups();
	const categoryName = getCategoryName(exercise?.categoryId ?? "");
	const owner = isAuthenticated && Boolean(exercise?.createdByUserId);
	const archived = Boolean(exercise?.archivedAt);

	useEffect(() => {
		if (task || !focusAfterTask) return;
		(focusAfterTask === "edit" ? editRef : deleteRef).current?.focus();
		setFocusAfterTask(undefined);
	}, [task, focusAfterTask]);

	const endTask = (status?: string) => {
		if (!task) return;
		setFocusAfterTask(task);
		setTask(undefined);
		setTaskBusy(false);
		setStatus(status);
	};
	const handleBusy = useCallback((busy: boolean) => setTaskBusy(busy), []);

	const overview = (
		<div ref={overviewRef} tabIndex={-1} className="tempo-focus space-y-6">
			<RetryFeedback
				state={detailRetry}
				errorText="Could not load the exercise details."
				loadingText="Loading exercise details…"
				label="Retry loading details"
			/>
			<ExerciseGallery
				imageUrls={imageUrls}
				displayName={displayName}
				onImageError={markFailed}
			/>
			<ExerciseFacts
				facts={[
					["Category", categoryName],
					["Level", exercise?.level],
					["Equipment", getEquipmentName(exercise?.equipmentId ?? undefined)],
					["Force", exercise?.force],
					["Mechanic", exercise?.mechanic],
				]}
			/>
			<MuscleList
				title="Primary muscles"
				names={getMuscleGroupNames(exercise?.primaryMuscleIds)}
				variant="default"
			/>
			<MuscleList
				title="Secondary muscles"
				names={getMuscleGroupNames(exercise?.secondaryMuscleIds)}
				variant="secondary"
			/>
			<ExerciseInstructions instructions={exercise?.instructions ?? []} />
		</div>
	);

	let title = displayName;
	let kicker = owner ? "Custom exercise" : "Exercise details";
	if (archived) kicker = "Archived exercise";
	let content: ReactNode;
	if (task === "edit" && exercise) {
		title = "Edit custom exercise";
		kicker = displayName;
		content = (
			<ExerciseForm
				exercise={exercise}
				onCancel={() => endTask()}
				onDirtyChange={handleBusy}
				onSaved={() => endTask("Changes saved.")}
			/>
		);
	} else if (task === "delete" && exercise) {
		title = `Delete ${displayName}?`;
		kicker = "Custom exercise";
		content = (
			<DeleteExerciseConfirmation
				exercise={exercise}
				onCancel={() => endTask()}
				onPendingChange={handleBusy}
				onDeleted={() => {
					toast.success(`${exercise.name} deleted`);
					onDeleted?.();
					onClose();
				}}
			/>
		);
	} else {
		content = (
			<>
				{/* Above the tabs, so a retry that signs in doesn't remount it */}
				<SessionCheckFeedback
					focusRef={isAuthenticated ? selectedTabRef : overviewRef}
					className="shrink-0 has-[p:not(:empty)]:px-6 has-[p:not(:empty)]:pt-3"
				/>
				{isAuthenticated ? (
					<Tabs
						value={view}
						onValueChange={(next) => {
							if (isView(next)) setView(next);
						}}
						className="flex min-h-0 flex-1 flex-col"
					>
						<TabsList
							aria-label="Exercise views"
							className="mx-6 mt-3 grid shrink-0 grid-cols-2"
						>
							<TabsTrigger
								ref={view === "overview" ? selectedTabRef : undefined}
								value="overview"
								className="min-h-10"
							>
								Overview
							</TabsTrigger>
							<TabsTrigger
								ref={view === "history" ? selectedTabRef : undefined}
								value="history"
								className="min-h-10"
							>
								History
							</TabsTrigger>
						</TabsList>
						<DialogBody asChild className="mt-0 px-6 py-5">
							<TabsContent value="overview">{overview}</TabsContent>
						</DialogBody>
						<DialogBody asChild className="mt-0 px-6 py-5">
							<TabsContent value="history">
								<ExerciseHistoryTab
									history={historyQuery.data}
									// This query can be disabled, and a disabled query stays pending
									isLoading={
										historyQuery.isPending &&
										historyQuery.fetchStatus !== "idle"
									}
									isError={historyQuery.isError}
								/>
							</TabsContent>
						</DialogBody>
					</Tabs>
				) : (
					<DialogBody className="px-6 py-5">{overview}</DialogBody>
				)}
				{owner ? (
					<div className="flex shrink-0 flex-wrap items-center gap-2 border-t bg-muted/30 px-6 py-3">
						<Button
							ref={editRef}
							type="button"
							variant="outline"
							onClick={() => {
								setStatus(undefined);
								setTask("edit");
							}}
						>
							<Pencil aria-hidden="true" />
							Edit exercise
						</Button>
						{archived ? null : (
							<Button
								ref={deleteRef}
								type="button"
								variant="ghost"
								onClick={() => {
									setStatus(undefined);
									setTask("delete");
								}}
								className="text-destructive hover:not-disabled:text-destructive"
							>
								<Trash2 aria-hidden="true" />
								Delete
							</Button>
						)}
						<div className="ms-auto">
							<InlineFeedback message={status} />
						</div>
					</div>
				) : null}
			</>
		);
	}

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				// A pending deletion settles before the dialog can close or go back.
				if (next || (task === "delete" && taskBusy)) return;
				// Any close request from a task returns to the exercise first.
				if (task) endTask();
				else onClose();
			}}
		>
			<DialogContent
				mobile="tall"
				dirty={task ? taskBusy : false}
				returnFocusRef={returnFocusRef}
				scroll="body"
				className="sm:h-[min(48rem,calc(100dvh-4rem))] sm:max-w-[40rem]"
			>
				<DialogHeader className="shrink-0 border-b px-6 pt-5 pb-4">
					<div className="flex items-center gap-3">
						{task ? null : (
							<div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-inset bg-primary/10 dark:bg-foreground/10">
								{thumbnail ? (
									<Image
										key={thumbnail}
										src={thumbnail}
										alt={displayName}
										width={48}
										height={48}
										layout="fixed"
										className="object-cover"
										onError={() => markFailed(thumbnail)}
									/>
								) : (
									<Dumbbell
										aria-hidden="true"
										className="size-6 text-primary dark:text-foreground"
									/>
								)}
							</div>
						)}
						<div className="min-w-0">
							<p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase wrap-anywhere">
								{kicker}
							</p>
							<DialogTitle className="text-xl leading-tight font-bold wrap-anywhere">
								{title}
							</DialogTitle>
							<DialogDescription className="sr-only">
								{task
									? "Finishing or cancelling returns you to this exercise."
									: `${formatDisplayName(categoryName || "Exercise")} details`}
							</DialogDescription>
						</div>
					</div>
				</DialogHeader>
				{content}
			</DialogContent>
		</Dialog>
	);
}

export const ExerciseDetailModal = (props: DetailProps): ReactNode => {
	// Each opening starts fresh on its initial view; closing keeps content mounted for its exit motion.
	const [opened, setOpened] = useState({ open: props.open, count: 0 });
	if (opened.open !== props.open) {
		setOpened({ open: props.open, count: opened.count + (props.open ? 1 : 0) });
	}
	return <ExerciseDialog key={opened.count} {...props} />;
};

export default ExerciseDetailModal;
