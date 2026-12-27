import {
	createFileRoute,
	useLocation,
	useNavigate,
} from "@tanstack/react-router";
import { Dumbbell, Play } from "lucide-react";
import { type RefObject, useRef, useState } from "react";
import { CurrentSessionPage } from "@/components/sessions/CurrentSessionPage";
import { EditSessionModal } from "@/components/sessions/EditSessionModal";
import { Button } from "@/components/ui/Button";
import { RetryFeedback } from "@/components/ui/RetryFeedback";
import { useCurrentSession, useUnits } from "@/hooks";
import { hasFailedWithoutData, useInlineRetry } from "@/hooks/use-inline-retry";
import type { WorkoutSession } from "@/lib/types";

function NoActiveWorkout({
	headingRef,
}: {
	headingRef: RefObject<HTMLHeadingElement | null>;
}) {
	const navigate = useNavigate();
	const [showNewSessionModal, setShowNewSessionModal] = useState(false);
	const handleModalClose = () => {
		setShowNewSessionModal(false);
	};
	return (
		<div className="min-h-[calc(100vh-4rem)] flex items-center justify-center">
			<div className="mx-auto w-full px-4 sm:px-6 lg:px-8 max-w-(--breakpoint-sm)">
				<div className="text-center py-12">
					<div className="w-20 h-20 rounded-full bg-linear-to-br from-primary/10 to-accent/20 dark:from-primary/20 dark:to-accent/30 flex items-center justify-center mx-auto mb-6">
						<Dumbbell className="w-10 h-10 text-primary/70 dark:text-foreground" />
					</div>
					<h1
						ref={headingRef}
						tabIndex={-1}
						className="text-2xl font-bold mb-2 focus:outline-none"
					>
						No Active Workout
					</h1>
					<p className="text-muted-foreground mb-6">
						Start a new workout session to begin tracking your exercises.
					</p>
					<div className="flex flex-col sm:flex-row gap-3 justify-center">
						<Button
							onClick={() => setShowNewSessionModal(true)}
							className="gap-2"
						>
							<Play className="h-4 w-4" />
							Start New Workout
						</Button>
						<Button
							variant="outline"
							onClick={async () => navigate({ to: "/" })}
						>
							Back to Dashboard
						</Button>
					</div>
				</div>
				<EditSessionModal
					open={showNewSessionModal}
					onClose={handleModalClose}
				/>
			</div>
		</div>
	);
}

function WorkoutPage() {
	const origin = useLocation({
		select: (location) => location.state.workoutOrigin,
	});
	const session = useCurrentSession();
	const units = useUnits();
	// Kept while the finish dialog is open: if a finish is saved but its response is lost,
	// a refetch drops the workout, which would close the dialog before the lifter can retry.
	const [finishingSession, setFinishingSession] = useState<WorkoutSession>();
	const currentSession = session.data ?? finishingSession;

	// Not `data`: a successful "no workout" has none
	const unloaded = [session, units].filter(
		(query) => query.dataUpdatedAt === 0,
	);
	const ready = unloaded.length === 0;
	const sessionFailed = hasFailedWithoutData(session);
	const failed = sessionFailed || hasFailedWithoutData(units);
	// If one load recovers by itself during the other's first, Retry stays, so that
	// it keeps focus until there is a heading to move it to
	const [offered, setOffered] = useState(failed);
	const offerRetry = failed || (offered && !ready);
	if (offered !== offerRetry) setOffered(offerRetry);
	const headingRef = useRef<HTMLHeadingElement>(null);
	// One retry for both, so that neither failure hides behind the other
	const loadRetry = useInlineRetry({
		failed: offerRetry,
		ready,
		isFetching: !ready && unloaded.every((query) => query.isFetching),
		refetch: async () => {
			const results = await Promise.all(
				unloaded.map((query) => query.refetch()),
			);
			return { isSuccess: results.every((result) => result.isSuccess) };
		},
		focusRef: headingRef,
	});
	return (
		<>
			<div
				className={
					// Retry holds focus until the heading below is there to take it
					ready
						? "sr-only"
						: "mx-auto w-full px-4 sm:px-6 lg:px-8 max-w-(--breakpoint-lg) mt-8"
				}
			>
				<RetryFeedback
					state={{
						...loadRetry,
						failed: failed && loadRetry.failed,
						retrying: loadRetry.retrying || (offerRetry && !failed),
					}}
					errorText={
						sessionFailed
							? "Could not check for a workout in progress."
							: "Could not load weight and repetition units."
					}
					loadingText="Loading..."
					label="Retry loading workout"
					pending={!ready}
				/>
			</div>
			{ready && !currentSession && <NoActiveWorkout headingRef={headingRef} />}
			{ready && currentSession && units.data && (
				<CurrentSessionPage
					key={currentSession.id}
					session={currentSession}
					units={units.data}
					origin={origin}
					headingRef={headingRef}
					onFinishOpenChange={(open) =>
						setFinishingSession(open ? currentSession : undefined)
					}
				/>
			)}
		</>
	);
}
export const Route = createFileRoute("/workout")({
	component: WorkoutPage,
});
export default Route;
