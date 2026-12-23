import {
	createFileRoute,
	useLocation,
	useNavigate,
} from "@tanstack/react-router";
import { Dumbbell, Play } from "lucide-react";
import { useState } from "react";
import { CurrentSessionPage } from "@/components/sessions/CurrentSessionPage";
import { EditSessionModal } from "@/components/sessions/EditSessionModal";
import { Button } from "@/components/ui/Button";
import { useCurrentSession, useUnits } from "@/hooks";
import type { WorkoutSessionWithData } from "@/lib/types";

function WorkoutPage() {
	const navigate = useNavigate();
	const origin = useLocation({
		select: (location) => location.state.workoutOrigin,
	});
	const { data: activeSession, isLoading: sessionLoading } =
		useCurrentSession();
	// Kept while the finish dialog is open: if a finish is saved but its response is lost,
	// a refetch drops the workout, which would close the dialog before the lifter can retry.
	const [finishingSession, setFinishingSession] =
		useState<WorkoutSessionWithData>();
	const currentSession = activeSession ?? finishingSession;
	const { data: units, isLoading: unitsLoading } = useUnits();
	const [showNewSessionModal, setShowNewSessionModal] = useState(false);
	const handleModalClose = () => {
		setShowNewSessionModal(false);
	};
	if (sessionLoading || unitsLoading || !units) {
		return (
			<div className="mx-auto w-full px-4 sm:px-6 lg:px-8 max-w-(--breakpoint-lg) mt-8">
				<p className="text-muted-foreground">Loading...</p>
			</div>
		);
	}
	if (!currentSession) {
		return (
			<div className="min-h-[calc(100vh-4rem)] flex items-center justify-center">
				<div className="mx-auto w-full px-4 sm:px-6 lg:px-8 max-w-(--breakpoint-sm)">
					<div className="text-center py-12">
						<div className="w-20 h-20 rounded-full bg-linear-to-br from-primary/10 to-accent/20 dark:from-primary/20 dark:to-accent/30 flex items-center justify-center mx-auto mb-6">
							<Dumbbell className="w-10 h-10 text-primary/70 dark:text-foreground" />
						</div>
						<h1 className="text-2xl font-bold mb-2">No Active Workout</h1>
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
	return (
		<CurrentSessionPage
			key={currentSession.id}
			session={currentSession}
			units={units}
			origin={origin}
			onFinishOpenChange={(open) =>
				setFinishingSession(open ? currentSession : undefined)
			}
		/>
	);
}
export const Route = createFileRoute("/workout")({
	component: WorkoutPage,
});
export default Route;
