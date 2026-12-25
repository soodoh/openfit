import { ChevronRight, Dumbbell, History } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { badgeVariants } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { ExerciseWithImageUrl } from "@/lib/types";
import { ExerciseImage } from "./ExerciseImage";
import { formatDisplayName } from "./exercise-format";
import { ProtoThumb } from "./prototype/PrototypeArt";
import { isMove, useProto } from "./prototype/prototype-state";

export type ExerciseView = "overview" | "history";

/** Primary muscle · equipment · level, with bodyweight named instead of omitted. */
export function exerciseSummary(
	level: string | undefined,
	names: { muscle?: string; equipment?: string },
): string {
	return [names.muscle, names.equipment ?? "bodyweight", level]
		.filter((part): part is string => Boolean(part))
		.map(formatDisplayName)
		.join(" · ");
}

/**
 * A compact library row. The main button opens Overview; signed-in users also get a
 * separate History action, never nested inside the row button.
 */
export function ExerciseRow({
	exercise,
	summary,
	showHistory,
	onOpen,
}: {
	exercise: ExerciseWithImageUrl;
	summary: string;
	showHistory: boolean;
	onOpen: (view: ExerciseView, trigger: HTMLElement) => void;
}): ReactNode {
	const proto = useProto(); // PROTOTYPE #167
	const summaryId = `exercise-${exercise.id}-summary`;
	const badgeId = `exercise-${exercise.id}-custom`;
	const custom = Boolean(exercise.createdByUserId);
	const open = (view: ExerciseView) => (event: MouseEvent<HTMLElement>) => {
		// WebKit does not focus buttons clicked with a pointer; focus return needs the opener.
		event.currentTarget.focus({ preventScroll: true });
		onOpen(view, event.currentTarget);
	};
	return (
		<li className="flex items-center gap-1 px-1 py-1 sm:px-2">
			<button
				type="button"
				onClick={open("overview")}
				aria-label={exercise.name}
				aria-describedby={custom ? `${summaryId} ${badgeId}` : summaryId}
				className="tempo-focus tempo-touch-target flex min-w-0 flex-1 items-center gap-3 rounded-control px-2 py-2 text-start motion-safe:transition-colors hover:bg-accent/60"
			>
				{proto.variant && isMove(exercise.name) ? (
					<ProtoThumb
						name={exercise.name}
						proto={proto}
						className="size-10 rounded-inset sm:size-12"
					/>
				) : (
					<span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-inset bg-primary/10 sm:size-12 dark:bg-foreground/10">
						<ExerciseImage
							src={exercise.imageUrl}
							alt=""
							width={48}
							height={48}
							layout="fixed"
							className="object-cover"
							fallback={
								<Dumbbell
									aria-hidden="true"
									className="size-5 text-primary dark:text-foreground"
								/>
							}
						/>
					</span>
				)}
				<span className="grid min-w-0 flex-1 gap-0.5">
					<span className="font-semibold leading-snug wrap-anywhere">
						{exercise.name}
					</span>
					<span id={summaryId} className="text-sm text-muted-foreground">
						{summary}
					</span>
					{custom ? (
						<span
							id={badgeId}
							className={badgeVariants({
								variant: "outline",
								className: "w-fit px-2 py-0 text-xs",
							})}
						>
							Custom
						</span>
					) : null}
				</span>
				{showHistory ? null : (
					<ChevronRight
						aria-hidden="true"
						className="size-4 shrink-0 text-muted-foreground"
					/>
				)}
			</button>
			{showHistory ? (
				<Button
					type="button"
					variant="ghost"
					aria-label={`History for ${exercise.name}`}
					onClick={open("history")}
					className="h-11 shrink-0 px-3 text-primary dark:text-foreground"
				>
					<History aria-hidden="true" />
					History
				</Button>
			) : null}
		</li>
	);
}
