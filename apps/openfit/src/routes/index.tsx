import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
	ArrowRight,
	CalendarCheck,
	CalendarDays,
	Dumbbell,
	Flame,
	LayoutGrid,
	Loader2,
	Play,
	Plus,
	Target,
	Trophy,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { ProgressAnalytics } from "@/components/dashboard/ProgressAnalytics";
import { useAuth } from "@/components/providers/AuthProvider";
import { CreateSessionButton } from "@/components/sessions/CreateSession";
import { ResumeSessionButton } from "@/components/sessions/ResumeSessionButton";
import { SessionSummaryCard } from "@/components/sessions/SessionSummaryCard";
import { WorkoutDetailDialog } from "@/components/sessions/WorkoutDetailDialog";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
	useCreateSession,
	useCurrentSession,
	useDashboardAnalytics,
	useDashboardStats,
	useRecentSessions,
	useTodayWorkouts,
	useUnits,
} from "@/hooks";
import { toast } from "@/lib/toast";
import type { TodayWorkout } from "@/lib/types";

function StatCard({
	icon,
	label,
	value,
}: {
	icon: ReactNode;
	label: string;
	value: number;
}) {
	return (
		<Card className="p-4 flex items-center gap-3">
			<div className="shrink-0 w-10 h-10 rounded-lg bg-primary/10 dark:bg-primary/20 flex items-center justify-center text-primary dark:text-foreground">
				{icon}
			</div>
			<div className="min-w-0">
				<div className="text-2xl font-bold">{value}</div>
				<div className="text-xs text-muted-foreground truncate">{label}</div>
			</div>
		</Card>
	);
}
function FeatureCard({
	href,
	icon,
	title,
	description,
}: {
	href: string;
	icon: ReactNode;
	title: string;
	description: string;
}) {
	return (
		<Link to={href} className="group block">
			<Card className="p-6 h-full transition-all duration-200 hover:shadow-lg hover:border-foreground/20 hover:-translate-y-0.5">
				<div className="flex items-start gap-4">
					<div className="shrink-0 w-12 h-12 rounded-lg bg-linear-to-br from-primary/10 to-accent/20 dark:from-primary/20 dark:to-accent/30 flex items-center justify-center text-primary dark:text-foreground group-hover:scale-110 transition-transform">
						{icon}
					</div>
					<div className="flex-1 min-w-0">
						<h3 className="font-semibold text-base group-hover:text-primary dark:group-hover:text-white transition-colors">
							{title}
						</h3>
						<p className="text-sm text-muted-foreground mt-1">{description}</p>
					</div>
					<ArrowRight className="h-5 w-5 text-muted-foreground/50 group-hover:text-primary dark:group-hover:text-white group-hover:translate-x-1 transition-all shrink-0" />
				</div>
			</Card>
		</Link>
	);
}
function EmptyActivity() {
	return (
		<Card className="border-dashed p-8 flex flex-col items-center justify-center text-center">
			<div className="w-16 h-16 rounded-full bg-linear-to-br from-primary/10 to-accent/20 dark:from-primary/20 dark:to-accent/30 flex items-center justify-center mb-4">
				<Plus className="w-8 h-8 text-primary/70 dark:text-foreground" />
			</div>
			<h3 className="text-lg font-semibold text-foreground mb-2">
				No workouts yet
			</h3>
			<p className="text-muted-foreground max-w-sm mb-6">
				Start your first workout session to begin tracking your fitness journey.
			</p>
			<CreateSessionButton />
		</Card>
	);
}
function StatsLoadingSkeleton() {
	const skeletonIds = ["total", "week", "streak", "routines"];
	return (
		<div className="grid grid-cols-2 md:grid-cols-4 gap-4">
			{skeletonIds.map((skeletonId) => (
				<Card
					key={`stats-loading-${skeletonId}`}
					className="p-4 flex items-center gap-3"
				>
					<div className="shrink-0 w-10 h-10 rounded-lg bg-muted animate-pulse" />
					<div className="flex-1">
						<div className="h-7 w-12 bg-muted rounded animate-pulse mb-1" />
						<div className="h-3 w-20 bg-muted rounded animate-pulse" />
					</div>
				</Card>
			))}
		</div>
	);
}
function RecentActivitySkeleton() {
	const skeletonIds = ["first", "second", "third"];
	return (
		<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
			{skeletonIds.map((skeletonId) => (
				<Card key={`activity-loading-${skeletonId}`} className="p-5">
					<div className="flex items-start justify-between mb-4">
						<div className="flex-1">
							<div className="h-5 w-32 bg-muted rounded animate-pulse mb-2" />
							<div className="h-4 w-24 bg-muted rounded animate-pulse" />
						</div>
					</div>
					<div className="flex items-center gap-4 mb-4">
						<div className="h-4 w-16 bg-muted rounded animate-pulse" />
						<div className="h-4 w-12 bg-muted rounded animate-pulse" />
					</div>
				</Card>
			))}
		</div>
	);
}
function ScheduledWorkoutCard({
	day,
	isInProgress,
	hasOtherActiveSession,
	isStarting,
	disableStart,
	onStart,
}: {
	day: TodayWorkout;
	isInProgress: boolean;
	hasOtherActiveSession: boolean;
	isStarting: boolean;
	disableStart: boolean;
	onStart: (day: TodayWorkout) => void;
}) {
	const exerciseLabel =
		day.exerciseCount === 1 ? "1 exercise" : `${day.exerciseCount} exercises`;
	const setLabel = day.setCount === 1 ? "1 set" : `${day.setCount} sets`;

	return (
		<Card className="p-5 flex items-center justify-between gap-4">
			<div className="flex items-start gap-3.5 min-w-0">
				<div className="shrink-0 w-10 h-10 rounded-lg bg-primary/10 dark:bg-primary/20 flex items-center justify-center text-primary dark:text-foreground">
					<CalendarCheck className="h-5 w-5" />
				</div>
				<div className="min-w-0">
					{day.routineName && (
						<p className="text-xs font-medium text-muted-foreground truncate">
							{day.routineName}
						</p>
					)}
					<h3 className="font-semibold text-base truncate">
						{day.description}
					</h3>
					<p className="text-xs text-muted-foreground mt-0.5">
						{exerciseLabel} · {setLabel}
					</p>
				</div>
			</div>
			{isInProgress ? (
				<Button
					variant="secondary"
					size="sm"
					asChild
					className="shrink-0 gap-1.5 bg-green-500/15 text-green-700 hover:bg-green-500/25 dark:text-green-400"
				>
					<Link to="/workout">
						<Play className="h-3.5 w-3.5" fill="currentColor" />
						In Progress
					</Link>
				</Button>
			) : (
				<Button
					size="sm"
					onClick={() => onStart(day)}
					disabled={hasOtherActiveSession || disableStart}
					className="shrink-0 gap-1.5"
				>
					{isStarting ? (
						<Loader2 className="h-3.5 w-3.5 animate-spin" />
					) : (
						<Play className="h-3.5 w-3.5" fill="currentColor" />
					)}
					Start
				</Button>
			)}
		</Card>
	);
}
function DashboardContent() {
	const navigate = useNavigate();
	const [selectedSessionId, setSelectedSessionId] = useState<
		string | undefined
	>(undefined);
	const [startingDayId, setStartingDayId] = useState<string | null>(null);
	const todayWeekday = new Date().getDay();
	const { data: stats, isLoading: statsLoading } = useDashboardStats();
	const {
		data: analytics,
		isLoading: analyticsLoading,
		isError: analyticsError,
		refetch: refetchAnalytics,
	} = useDashboardAnalytics();
	const { data: recentSessions, isLoading: recentLoading } =
		useRecentSessions();
	const { data: todayWorkouts } = useTodayWorkouts(todayWeekday);
	const { data: currentSession, isLoading: currentLoading } =
		useCurrentSession();
	const { data: units, isLoading: unitsLoading } = useUnits();
	const createSessionMutation = useCreateSession();
	const isLoading =
		statsLoading || recentLoading || currentLoading || unitsLoading;
	const handleStartScheduledWorkout = async (day: TodayWorkout) => {
		setStartingDayId(day.id);
		try {
			await createSessionMutation.mutateAsync({
				templateId: day.id,
			});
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
	let recentActivityContent: ReactNode;
	if (isLoading) {
		recentActivityContent = <RecentActivitySkeleton />;
	} else if (!recentSessions || recentSessions.length === 0) {
		recentActivityContent = <EmptyActivity />;
	} else {
		recentActivityContent = (
			<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
				{recentSessions.map((session) => (
					<SessionSummaryCard
						key={session.id}
						session={session}
						onClick={() => setSelectedSessionId(session.id)}
						showEditMenu={false}
						prCount={analytics?.sessionPrCounts?.[session.id]}
					/>
				))}
			</div>
		);
	}
	return (
		<div className="min-h-[calc(100vh-4rem)]">
			{/* Hero Section */}
			<div className="border-b border-border/50 bg-linear-to-b from-accent/5 to-transparent">
				<div className="mx-auto w-full px-4 sm:px-6 lg:px-8 max-w-(--breakpoint-xl) py-8 md:py-12">
					{/* Resume Session Banner */}
					{currentSession && (
						<div className="mb-8">
							<ResumeSessionButton session={currentSession} />
						</div>
					)}

					{/* Welcome Header */}
					<div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
						<div>
							<h1 className="text-3xl md:text-4xl font-bold tracking-tight text-foreground">
								Welcome back
							</h1>
							<p className="text-muted-foreground mt-1">
								Ready to crush your next workout?
							</p>
						</div>
						<CreateSessionButton />
					</div>

					{/* Stats Grid */}
					{isLoading || !stats ? (
						<StatsLoadingSkeleton />
					) : (
						<div className="grid grid-cols-2 md:grid-cols-4 gap-4">
							<StatCard
								icon={<Trophy className="h-5 w-5" />}
								label="Total Sessions"
								value={stats.totalSessions}
							/>
							<StatCard
								icon={<CalendarDays className="h-5 w-5" />}
								label="This Week"
								value={stats.thisWeekSessions}
							/>
							<StatCard
								icon={<Flame className="h-5 w-5" />}
								label="Day Streak"
								value={stats.currentStreak}
							/>
							<StatCard
								icon={<LayoutGrid className="h-5 w-5" />}
								label="Routines"
								value={stats.totalRoutines}
							/>
						</div>
					)}
				</div>
			</div>

			{/* Main Content */}
			<div className="mx-auto w-full px-4 sm:px-6 lg:px-8 max-w-(--breakpoint-xl) py-8">
				{/* Today's Scheduled Workout */}
				{todayWorkouts && todayWorkouts.length > 0 && (
					<div className="mb-12">
						<h2 className="text-xl font-semibold mb-4">
							Today&apos;s Scheduled Workout
						</h2>
						<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
							{todayWorkouts.map((day) => {
								const isInProgress = currentSession?.templateId === day.id;
								const hasOtherActiveSession =
									Boolean(currentSession) && !isInProgress;
								return (
									<ScheduledWorkoutCard
										key={day.id}
										day={day}
										isInProgress={isInProgress}
										hasOtherActiveSession={hasOtherActiveSession}
										isStarting={startingDayId === day.id}
										disableStart={startingDayId !== null || currentLoading}
										onStart={(selectedDay) =>
											void handleStartScheduledWorkout(selectedDay)
										}
									/>
								);
							})}
						</div>
					</div>
				)}

				{/* Feature Cards */}
				<section aria-labelledby="quick-access" className="mb-12">
					<h2 id="quick-access" className="text-xl font-semibold mb-4">
						Quick Access
					</h2>
					<div className="grid grid-cols-1 md:grid-cols-3 gap-4">
						<FeatureCard
							href="/routines"
							icon={<Target className="h-6 w-6" />}
							title="Routines"
							description="Create and manage your workout templates"
						/>
						<FeatureCard
							href="/exercises"
							icon={<Dumbbell className="h-6 w-6" />}
							title="Exercises"
							description="Browse the exercise library"
						/>
						<FeatureCard
							href="/logs"
							icon={<CalendarDays className="h-6 w-6" />}
							title="Workout Logs"
							description="Review your past sessions"
						/>
					</div>
				</section>

				{/* Progress & Analytics */}
				<ProgressAnalytics
					analytics={analytics}
					isLoading={analyticsLoading}
					isError={analyticsError}
					onRetry={() => void refetchAnalytics()}
				/>

				{/* Recent Activity */}
				<div>
					<div className="flex items-center justify-between mb-4">
						<h2 className="text-xl font-semibold">Recent Activity</h2>
						{recentSessions && recentSessions.length > 0 && (
							<Link
								to="/logs"
								className="text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
							>
								View all
								<ArrowRight className="h-4 w-4" />
							</Link>
						)}
					</div>

					{recentActivityContent}
				</div>
			</div>

			{/* Session Detail Modal */}
			{units && (
				<WorkoutDetailDialog
					sessionId={selectedSessionId}
					units={units}
					open={Boolean(selectedSessionId)}
					onClose={() => setSelectedSessionId(undefined)}
					prCount={
						selectedSessionId
							? analytics?.sessionPrCounts?.[selectedSessionId]
							: undefined
					}
				/>
			)}
		</div>
	);
}
function Home() {
	const { isAuthenticated, isLoading: authLoading } = useAuth();
	const navigate = useNavigate();
	useEffect(() => {
		if (!authLoading && !isAuthenticated) {
			void navigate({ to: "/signin" });
		}
	}, [authLoading, isAuthenticated, navigate]);
	if (authLoading) {
		return (
			<div className="flex items-center justify-center min-h-[calc(100vh-4rem)]">
				<Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
			</div>
		);
	}
	if (!isAuthenticated) {
		return null;
	}
	return <DashboardContent />;
}
export const Route = createFileRoute("/")({
	component: Home,
});
export default Route;
