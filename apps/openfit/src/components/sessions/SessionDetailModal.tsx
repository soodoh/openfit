import { Link } from "@tanstack/react-router";
import dayjs from "dayjs";
import {
	Activity,
	Calendar as CalendarIcon,
	CheckCircle2,
	Trash2,
	Trophy,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/Dialog";
import { WorkoutList } from "@/components/workoutSet/WorkoutList";
import { useSession } from "@/hooks";
import { useWorkoutRest } from "@/hooks/use-workout-rest";
import type { Units, WorkoutSessionWithData } from "@/lib/types";
import { ListView } from "@/lib/types";
import { DeleteSessionModal } from "./DeleteSessionModal";
import { EditDurationPopover } from "./EditDurationPopover";
import { EditNamePopover } from "./EditNamePopover";
import { EditNotesPopover } from "./EditNotesPopover";
import { EditRatingPopover } from "./EditRatingPopover";
import { RestTimer } from "./RestTimer";

function ActiveSessionDetailWorkout({
	session,
	units,
}: {
	session: WorkoutSessionWithData;
	units: Units;
}) {
	const rest = useWorkoutRest(session.id);
	return (
		<>
			<RestTimer rest={rest} />
			<WorkoutList
				view={ListView.CurrentSession}
				sessionOrDayId={session.id}
				setGroups={session.setGroups}
				units={units}
				startRestTimer={rest.start}
			/>
		</>
	);
}

export const SessionDetailModal = ({
	sessionId,
	units,
	open,
	onClose,
	isActive = false,
	prCount,
}: {
	sessionId: string | undefined;
	units: Units;
	open: boolean;
	onClose: () => void;
	isActive?: boolean;
	prCount?: number;
}): ReactNode => {
	const [showDeleteModal, setShowDeleteModal] = useState(false);
	// Fetch full session data when modal is open
	const { data: session } = useSession(sessionId ?? undefined);
	if (!sessionId || !session) {
		return (
			<Dialog open={open} onOpenChange={() => onClose()}>
				<DialogContent className="sm:max-w-[700px]">
					<DialogTitle className="sr-only">Loading session</DialogTitle>
					<div className="flex items-center justify-center py-8">
						<p className="text-muted-foreground">Loading session...</p>
					</div>
				</DialogContent>
			</Dialog>
		);
	}
	const durationDate =
		session.startTime && session.endTime
			? dayjs.duration(dayjs(session.endTime).diff(dayjs(session.startTime)))
			: null;
	const formatDuration = () => {
		if (!durationDate) {
			return undefined;
		}
		const hours = durationDate.hours();
		const mins = durationDate.minutes();
		if (hours > 0) {
			return `${hours}h ${mins}m`;
		}
		return `${mins} min`;
	};
	const handleDeleteSuccess = () => {
		setShowDeleteModal(false);
		onClose();
	};
	return (
		<>
			<Dialog open={open} onOpenChange={() => onClose()}>
				<DialogContent
					mobile="tall"
					className="sm:max-w-[700px] p-0 flex flex-col"
				>
					{/* Header */}
					<DialogHeader className="px-6 pt-6 pb-4 bg-linear-to-br from-accent/10 via-transparent to-primary/5 shrink-0">
						<div className="flex items-start gap-4 pr-8">
							<div className="w-12 h-12 rounded-xl bg-primary/10 dark:bg-foreground/10 flex items-center justify-center shrink-0">
								<CheckCircle2 className="h-6 w-6 text-primary dark:text-foreground" />
							</div>
							<div className="flex-1 min-w-0">
								<div className="flex items-center flex-wrap gap-2 text-sm text-muted-foreground mb-1">
									<CalendarIcon className="h-3.5 w-3.5" />
									<span>{dayjs(session.startTime).format("MMMM D, YYYY")}</span>
									{isActive && (
										<span className="px-2 py-0.5 bg-primary text-primary-foreground text-xs font-medium rounded-full">
											In Progress
										</span>
									)}
									{prCount !== undefined && prCount > 0 && (
										<span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 text-xs font-medium">
											<Trophy className="w-3 h-3 shrink-0" />
											<span>
												{prCount} {prCount === 1 ? "PR" : "PRs"}
											</span>
										</span>
									)}
								</div>
								<div className="flex items-center gap-2">
									<DialogTitle className="text-xl font-bold tracking-tight truncate">
										{session.name || "Workout Session"}
									</DialogTitle>
									<EditNamePopover session={session} />
								</div>
								<DialogDescription className="sr-only">
									View workout session details
								</DialogDescription>
							</div>
						</div>
					</DialogHeader>

					{/* Scrollable Content */}
					<div className="flex-1 overflow-y-auto px-6 pb-6">
						{/* Stats Cards */}
						<div className="grid grid-cols-3 gap-3 py-4">
							{/* Duration Card */}
							<EditDurationPopover
								session={session}
								formattedDuration={formatDuration()}
							/>

							{/* Rating Card */}
							<EditRatingPopover session={session} />

							{/* Notes Card */}
							<EditNotesPopover session={session} />
						</div>

						{/* Exercise/Set Stats Card */}
						{session.setGroups.length > 0 && (
							<div className="flex items-center gap-3 p-3 rounded-xl bg-card border mb-4">
								<div className="w-9 h-9 rounded-lg bg-primary/10 dark:bg-foreground/10 flex items-center justify-center shrink-0">
									<Activity className="h-4 w-4 text-primary dark:text-foreground" />
								</div>
								<div className="min-w-0">
									<p className="text-xs text-muted-foreground leading-none mb-1">
										Workout
									</p>
									<p className="text-sm font-semibold leading-none">
										{session.setGroups.length}{" "}
										{session.setGroups.length === 1 ? "exercise" : "exercises"}{" "}
										•{" "}
										{session.setGroups.reduce(
											(acc, group) => acc + group.sets.length,
											0,
										)}{" "}
										{session.setGroups.reduce(
											(acc, group) => acc + group.sets.length,
											0,
										) === 1
											? "set"
											: "sets"}
									</p>
								</div>
							</div>
						)}

						{/* Continue Workout for active sessions */}
						{isActive && (
							<div className="pb-4">
								<Button asChild className="w-full">
									<Link to="/workout" state={{ workoutOrigin: "/logs" }}>
										Continue Workout
									</Link>
								</Button>
							</div>
						)}

						{/* Workout List */}
						<div className="pt-2 border-t">
							{isActive ? (
								<ActiveSessionDetailWorkout
									key={session.id}
									session={session}
									units={units}
								/>
							) : (
								<WorkoutList
									view={ListView.ViewSession}
									sessionOrDayId={session.id}
									setGroups={session.setGroups}
									units={units}
								/>
							)}
						</div>

						{/* Delete Button */}
						<div className="pt-4">
							<Button
								variant="outline"
								onClick={() => setShowDeleteModal(true)}
								className="w-full gap-2"
							>
								<Trash2 className="h-4 w-4" />
								Delete Session
							</Button>
						</div>
					</div>
				</DialogContent>
			</Dialog>

			{/* Delete Modal */}
			<DeleteSessionModal
				open={showDeleteModal}
				onClose={handleDeleteSuccess}
				sessionId={session.id}
			/>
		</>
	);
};

export default SessionDetailModal;
