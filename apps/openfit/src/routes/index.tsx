import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { SessionCheckError } from "@/components/auth/SessionCheckError";
import { GuestLanding } from "@/components/dashboard/GuestLanding";
import { LaunchArea } from "@/components/dashboard/LaunchArea";
import { ProgressAnalytics } from "@/components/dashboard/ProgressAnalytics";
import { RecentWorkouts } from "@/components/dashboard/RecentWorkouts";
import { TrainingSummary } from "@/components/dashboard/TrainingSummary";
import { useAuth } from "@/components/providers/AuthProvider";
import { WorkoutDetailDialog } from "@/components/sessions/WorkoutDetailDialog";
import {
	useCreateSession,
	useCurrentSession,
	useDashboardAnalytics,
	useDashboardStats,
	useRecentSessions,
	useTodayWorkouts,
} from "@/hooks";
import { hasFailedWithoutData } from "@/hooks/use-inline-retry";
import { toast } from "@/lib/toast";
import type { TodayWorkout } from "@/lib/types";

function Dashboard() {
	const navigate = useNavigate();
	const [selectedSessionId, setSelectedSessionId] = useState<string>();
	const [startingDayId, setStartingDayId] = useState<string | null>(null);
	const stats = useDashboardStats();
	const analytics = useDashboardAnalytics();
	const recent = useRecentSessions();
	const today = useTodayWorkouts(new Date().getDay());
	const current = useCurrentSession();
	const createSession = useCreateSession();
	const prCounts = analytics.data?.sessionPrCounts;

	const startScheduledWorkout = async (day: TodayWorkout) => {
		setStartingDayId(day.id);
		try {
			await createSession.mutateAsync({ templateId: day.id });
			void navigate({ to: "/workout" });
		} catch (error) {
			toast.error({
				title: "Could not start workout",
				description:
					error instanceof Error ? error.message : "Please try again.",
			});
		} finally {
			setStartingDayId(null);
		}
	};

	return (
		<main className="mx-auto w-full max-w-(--breakpoint-xl) px-4 py-6 sm:px-6 md:py-8 lg:px-8">
			<div className="mb-4">
				<p className="text-tempo-caption text-muted-foreground">
					Training home
				</p>
				<h1 className="text-tempo-page">Dashboard</h1>
			</div>
			<LaunchArea
				today={today}
				current={current}
				firstWorkout={!recent.isError && recent.data?.length === 0}
				startingDayId={startingDayId}
				onStart={(day) => void startScheduledWorkout(day)}
			/>
			{/* Phones read history before analysis; desktop puts progress alongside. */}
			<div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
				<div className="grid gap-4">
					<RecentWorkouts
						query={recent}
						prCounts={prCounts}
						onOpen={setSelectedSessionId}
					/>
					<TrainingSummary query={stats} />
				</div>
				<section aria-label="Progress & analytics">
					<ProgressAnalytics
						analytics={analytics.data}
						// Not isLoading, which is false for a first load paused offline
						isLoading={analytics.isPending}
						recovery={{
							failedWithoutData: hasFailedWithoutData(analytics),
							isFetching: analytics.isFetching,
							refetch: analytics.refetch,
						}}
					/>
				</section>
			</div>

			<WorkoutDetailDialog
				sessionId={selectedSessionId}
				open={Boolean(selectedSessionId)}
				onClose={() => setSelectedSessionId(undefined)}
				prCount={selectedSessionId ? prCounts?.[selectedSessionId] : undefined}
			/>
		</main>
	);
}

function Home() {
	const { isAuthenticated, isLoading, sessionCheckFailed } = useAuth();
	if (isLoading) {
		// Neither home: the session decides which one to show.
		return (
			<div
				role="status"
				aria-label="Loading OpenFit"
				className="flex flex-1 items-center justify-center"
			>
				<Loader2
					className="size-8 animate-spin text-muted-foreground"
					aria-hidden="true"
				/>
			</div>
		);
	}
	if (sessionCheckFailed) return <SessionCheckError />;
	return isAuthenticated ? <Dashboard /> : <GuestLanding />;
}

export const Route = createFileRoute("/")({
	component: Home,
});
export default Route;
