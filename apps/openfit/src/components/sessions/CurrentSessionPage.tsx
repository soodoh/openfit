import { useIsMutating } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { type RefObject, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { WorkoutList } from "@/components/workoutSet/WorkoutList";
import { WorkoutRestProvider } from "@/components/workoutSet/WorkoutRestContext";
import { setUpdateMutationKey } from "@/hooks/mutations/use-set-mutations";
import { useWorkoutRest } from "@/hooks/use-workout-rest";
import { getSessionProgress } from "@/lib/session-progress";
import type { Units, WorkoutSession } from "@/lib/types";
import { ListView } from "@/lib/types";
import { getWorkoutBackLink } from "@/lib/workout-origin";
import { CurrentDuration } from "./CurrentDuration";
import { EditSessionMenu } from "./EditSessionMenu";
import { FinishSessionModal } from "./FinishSessionModal";
import { RestTimer } from "./RestTimer";

export function CurrentSessionPage({
	session,
	units,
	origin,
	headingRef,
	onFinishOpenChange,
}: {
	session: WorkoutSession;
	units: Units;
	origin?: string;
	/** For a page that moves focus here once the workout has loaded. */
	headingRef?: RefObject<HTMLHeadingElement | null>;
	onFinishOpenChange?: (open: boolean) => void;
}) {
	const [finishOpen, setFinishOpen] = useState(false);
	const changeFinishOpen = (open: boolean) => {
		setFinishOpen(open);
		onFinishOpenChange?.(open);
	};
	const finishButton = useRef<HTMLButtonElement>(null);
	const rest = useWorkoutRest(session.id);
	const saving = useIsMutating({ mutationKey: setUpdateMutationKey }) > 0;
	const back = getWorkoutBackLink(origin);
	const { completedSets, totalSets } = getSessionProgress(session.setGroups);
	return (
		<main
			aria-label="Active workout"
			className="mx-auto w-full max-w-(--breakpoint-lg) px-3 pb-(--workout-bar-space) sm:px-6"
		>
			<header className="border-b pb-4 pt-2">
				<div className="flex items-center justify-between gap-2">
					<Button variant="ghost" size="sm" asChild className="-ml-2">
						<Link to={back.to}>
							<ArrowLeft aria-hidden="true" />
							{back.label}
						</Link>
					</Button>
					<EditSessionMenu session={session} />
				</div>
				<div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
					<div className="min-w-0">
						<p className="text-sm font-medium text-muted-foreground">
							Active workout
						</p>
						<h1
							ref={headingRef}
							tabIndex={-1}
							className="wrap-break-word text-tempo-title font-bold focus:outline-none"
						>
							{session.name || "Workout Session"}
						</h1>
					</div>
					<CurrentDuration startTime={session.startTime} />
				</div>
				{session.notes && (
					<p className="mt-2 wrap-break-word text-sm text-muted-foreground">
						{session.notes}
					</p>
				)}
			</header>

			<WorkoutRestProvider start={rest.start}>
				<WorkoutList
					view={ListView.CurrentSession}
					sessionOrDayId={session.id}
					setGroups={session.setGroups}
					units={units}
				/>
			</WorkoutRestProvider>

			<section
				aria-label="Active workout bar"
				data-workout-bar=""
				className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-(--workout-safe-bottom) pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
			>
				<div className="mx-auto flex min-h-16 w-full max-w-(--breakpoint-lg) items-center justify-between gap-2 px-3 py-2 sm:px-6">
					<p className="text-xs text-muted-foreground">
						<span className="tempo-numeric block font-semibold text-foreground sm:inline">
							{completedSets}/{totalSets}
						</span>{" "}
						logged
					</p>
					<div className="flex min-w-0 items-center gap-2">
						<RestTimer rest={rest} />
						<Button
							ref={finishButton}
							type="button"
							size="sm"
							disabled={saving}
							className="min-h-11"
							onClick={() => changeFinishOpen(true)}
						>
							Finish
						</Button>
					</div>
				</div>
			</section>
			<FinishSessionModal
				session={session}
				open={finishOpen}
				onOpenChange={changeFinishOpen}
				returnFocusRef={finishButton}
			/>
		</main>
	);
}

export default CurrentSessionPage;
