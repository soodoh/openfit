import dayjs from "dayjs";
import { BarChart3, Layers, TrendingUp, Trophy } from "lucide-react";
import { type ReactNode, useState } from "react";
import { ExerciseDetailModal } from "@/components/exercises/exercise-detail-modal";
import { Card } from "@/components/ui/card";
import type {
	DashboardAnalytics,
	MuscleGroupDistributionItem,
	PersonalRecordItem,
	WeeklyVolumeBucket,
} from "@/lib/types";

const CHART_COLORS = [
	"hsl(var(--chart-1))",
	"hsl(var(--chart-2))",
	"hsl(var(--chart-3))",
	"hsl(var(--chart-4))",
	"hsl(var(--chart-5))",
] as const;

function formatCompactVolume(value: number): string {
	if (value >= 1_000_000) {
		return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
	}
	if (value >= 1_000) {
		return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
	}
	return value.toLocaleString();
}

function formatDisplayName(value: string): string {
	return value
		.split(" ")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}

function formatWeight(value: number, unit: string): string {
	const formatted = value.toLocaleString();
	return unit ? `${formatted} ${unit}` : formatted;
}

function ProgressAnalyticsSkeleton(): ReactNode {
	return (
		<div
			className="mb-12"
			role="status"
			aria-busy="true"
			aria-label="Loading analytics"
		>
			<div className="h-7 w-48 bg-muted rounded animate-pulse mb-4" />
			<div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
				<Card className="p-5 lg:col-span-7">
					<div className="h-5 w-36 bg-muted rounded animate-pulse mb-2" />
					<div className="h-4 w-48 bg-muted rounded animate-pulse mb-6" />
					<div className="h-40 w-full bg-muted rounded animate-pulse" />
				</Card>
				<Card className="p-5 lg:col-span-5">
					<div className="h-5 w-44 bg-muted rounded animate-pulse mb-2" />
					<div className="h-4 w-32 bg-muted rounded animate-pulse mb-6" />
					<div className="space-y-3">
						{["m1", "m2", "m3", "m4"].map((id) => (
							<div key={id} className="space-y-1.5">
								<div className="h-3.5 w-28 bg-muted rounded animate-pulse" />
								<div className="h-2 w-full bg-muted rounded-full animate-pulse" />
							</div>
						))}
					</div>
				</Card>
				<Card className="p-5 lg:col-span-12">
					<div className="h-5 w-40 bg-muted rounded animate-pulse mb-4" />
					<div className="grid grid-cols-1 md:grid-cols-2 gap-3">
						{["p1", "p2", "p3", "p4"].map((id) => (
							<div
								key={id}
								className="h-14 w-full bg-muted rounded-lg animate-pulse"
							/>
						))}
					</div>
				</Card>
			</div>
		</div>
	);
}

function WeeklyVolumeCard({
	weeklyVolume,
	totalVolume30d,
	primaryWeightUnit,
}: {
	weeklyVolume: WeeklyVolumeBucket[];
	totalVolume30d: number;
	primaryWeightUnit: string;
}): ReactNode {
	const width = 440;
	const height = 180;
	const padTop = 24;
	const padBottom = 30;
	const padX = 12;
	const chartHeight = height - padTop - padBottom;
	const plotWidth = width - padX * 2;
	const bucketCount = Math.max(weeklyVolume.length, 1);
	const slotWidth = plotWidth / bucketCount;
	const barWidth = Math.min(34, slotWidth * 0.56);

	const peakVolume = Math.max(
		...weeklyVolume.map((bucket) => bucket.volume),
		0,
	);
	const chartMaxVolume = Math.max(peakVolume, 1);
	const totalSessions = weeklyVolume.reduce(
		(sum, bucket) => sum + bucket.sessions,
		0,
	);
	const currentWeek = weeklyVolume[weeklyVolume.length - 1];
	const currentWeekSessions = currentWeek?.sessions ?? 0;

	return (
		<Card className="p-5 lg:col-span-7 flex flex-col">
			<div className="flex flex-wrap items-start justify-between gap-2 mb-4">
				<div>
					<h3 className="font-semibold text-base flex items-center gap-2">
						<BarChart3 className="h-4 w-4 text-muted-foreground" />
						Weekly Volume
					</h3>
					<p className="text-xs text-muted-foreground mt-0.5">
						Last {weeklyVolume.length}{" "}
						{weeklyVolume.length === 1 ? "week" : "weeks"} · {totalSessions}{" "}
						{totalSessions === 1 ? "session" : "sessions"} total
					</p>
				</div>
				<div className="text-right">
					<p className="text-sm font-semibold lining-nums tabular-nums">
						{formatWeight(totalVolume30d, primaryWeightUnit)}
					</p>
					<p className="text-xs text-muted-foreground">30-day volume</p>
				</div>
			</div>

			<div className="flex-1 flex flex-col justify-end">
				<svg
					role="img"
					aria-label={`Weekly training volume across ${weeklyVolume.length} weeks, ${totalVolume30d.toLocaleString()} ${primaryWeightUnit} lifted in the last 30 days`}
					viewBox={`0 0 ${width} ${height}`}
					className="w-full h-44 overflow-visible"
				>
					{/* Horizontal guide lines */}
					{[0, 0.5, 1].map((ratio) => {
						const y = padTop + chartHeight * (1 - ratio);
						return (
							<line
								key={ratio}
								x1={padX}
								y1={y}
								x2={width - padX}
								y2={y}
								stroke="currentColor"
								strokeOpacity={ratio === 0 ? 0.2 : 0.1}
								strokeDasharray={ratio === 0 ? undefined : "3 3"}
							/>
						);
					})}

					{weeklyVolume.map((bucket, index) => {
						const centerX = padX + slotWidth * index + slotWidth / 2;
						const barX = centerX - barWidth / 2;
						const rawHeight =
							bucket.volume > 0
								? (bucket.volume / chartMaxVolume) * chartHeight
								: 0;
						const barHeight = bucket.volume > 0 ? Math.max(rawHeight, 4) : 2;
						const barY = padTop + chartHeight - barHeight;
						const isEmpty = bucket.volume === 0;

						return (
							<g key={bucket.weekStart}>
								<title>
									{`${bucket.label}: ${formatWeight(bucket.volume, primaryWeightUnit)} (${bucket.sessions} ${bucket.sessions === 1 ? "session" : "sessions"}, ${bucket.sets} ${bucket.sets === 1 ? "set" : "sets"})`}
								</title>
								<rect
									x={barX}
									y={barY}
									width={barWidth}
									height={barHeight}
									rx={isEmpty ? 1 : 4}
									fill={isEmpty ? "currentColor" : "hsl(var(--chart-1))"}
									fillOpacity={isEmpty ? 0.15 : 0.9}
								/>
								{!isEmpty && (
									<text
										x={centerX}
										y={barY - 6}
										textAnchor="middle"
										className="fill-muted-foreground text-[10px] lining-nums tabular-nums"
									>
										{formatCompactVolume(bucket.volume)}
									</text>
								)}
								<text
									x={centerX}
									y={height - 8}
									textAnchor="middle"
									className="fill-muted-foreground text-[10px]"
								>
									{bucket.label}
								</text>
							</g>
						);
					})}
				</svg>

				<div className="flex items-center justify-between text-xs text-muted-foreground pt-2 mt-2 border-t border-border/50">
					<span>
						This week: {currentWeekSessions}{" "}
						{currentWeekSessions === 1 ? "session" : "sessions"}
					</span>
					<span className="lining-nums tabular-nums">
						Peak week: {formatWeight(peakVolume, primaryWeightUnit)}
					</span>
				</div>
			</div>
		</Card>
	);
}

function MuscleGroupBalanceCard({
	muscleGroupDistribution,
}: {
	muscleGroupDistribution: MuscleGroupDistributionItem[];
}): ReactNode {
	return (
		<Card className="p-5 lg:col-span-5 flex flex-col">
			<div className="mb-4">
				<h3 className="font-semibold text-base flex items-center gap-2">
					<Layers className="h-4 w-4 text-muted-foreground" />
					Muscle Group Balance (30d)
				</h3>
				<p className="text-xs text-muted-foreground mt-0.5">
					Completed sets by primary muscle group
				</p>
			</div>

			{muscleGroupDistribution.length === 0 ? (
				<div className="flex-1 flex items-center justify-center py-8 text-center">
					<p className="text-sm text-muted-foreground">
						No completed sets logged in the last 30 days.
					</p>
				</div>
			) : (
				<div className="space-y-3">
					{muscleGroupDistribution.map((item, index) => {
						const color = CHART_COLORS[index % CHART_COLORS.length];
						return (
							<div key={item.muscleGroupId} className="space-y-1">
								<div className="flex items-center justify-between text-xs">
									<span className="font-medium truncate pr-2">
										{formatDisplayName(item.name)}
									</span>
									<span className="text-muted-foreground lining-nums tabular-nums shrink-0">
										{item.sets} {item.sets === 1 ? "set" : "sets"} (
										{item.percentage}%)
									</span>
								</div>
								<div className="h-2 w-full rounded-full bg-muted/50 overflow-hidden">
									<div
										className="h-full rounded-full transition-all"
										style={{
											width: `${Math.max(item.percentage, 2)}%`,
											backgroundColor: color,
										}}
									/>
								</div>
							</div>
						);
					})}
				</div>
			)}
		</Card>
	);
}

function PersonalRecordsCard({
	personalRecords,
	onSelectExercise,
}: {
	personalRecords: PersonalRecordItem[];
	onSelectExercise: (exercise: { id: string; name: string }) => void;
}): ReactNode {
	return (
		<Card className="p-5 lg:col-span-12">
			<div className="flex items-center justify-between mb-4">
				<div>
					<h3 className="font-semibold text-base flex items-center gap-2">
						<Trophy className="h-4 w-4 text-amber-500" />
						Personal Records
					</h3>
					<p className="text-xs text-muted-foreground mt-0.5">
						All-time best lifts across completed sessions
					</p>
				</div>
			</div>

			{personalRecords.length === 0 ? (
				<div className="py-6 text-center">
					<p className="text-sm text-muted-foreground">
						Log weighted sets to start tracking personal records.
					</p>
				</div>
			) : (
				<div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
					{personalRecords.map((record) => (
						<button
							key={record.exerciseId}
							type="button"
							onClick={() =>
								onSelectExercise({
									id: record.exerciseId,
									name: record.exerciseName,
								})
							}
							className="flex items-center justify-between gap-3 p-3 rounded-lg border border-border/60 bg-background/50 hover:bg-muted/40 hover:border-foreground/20 transition-colors text-left w-full"
						>
							<div className="flex items-center gap-3 min-w-0">
								<div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
									<Trophy className="h-4 w-4" />
								</div>
								<div className="min-w-0">
									<p className="text-sm font-medium truncate">
										{record.exerciseName}
									</p>
									<p className="text-xs text-muted-foreground">
										{dayjs(record.date).format("MMM D, YYYY")}
									</p>
								</div>
							</div>
							<div className="text-right shrink-0 lining-nums tabular-nums">
								<p className="text-sm font-semibold">
									{formatWeight(record.maxWeight, record.unit)}
								</p>
								<p className="text-xs text-muted-foreground">
									Est. 1RM {formatWeight(record.bestE1rm, record.unit)}
								</p>
							</div>
						</button>
					))}
				</div>
			)}
		</Card>
	);
}

export function ProgressAnalytics({
	analytics,
	isLoading = false,
}: {
	analytics: DashboardAnalytics | undefined;
	isLoading?: boolean;
}): ReactNode {
	const [selectedExercise, setSelectedExercise] = useState<{
		id: string;
		name: string;
	} | null>(null);

	if (isLoading) {
		return <ProgressAnalyticsSkeleton />;
	}

	const hasAnalyticsData =
		analytics !== undefined &&
		(analytics.weeklyVolume.some((bucket) => bucket.volume > 0) ||
			analytics.muscleGroupDistribution.length > 0 ||
			analytics.personalRecords.length > 0);

	if (!analytics || !hasAnalyticsData) {
		return (
			<div className="mb-12">
				<h2 className="text-xl font-semibold mb-4">Progress &amp; Analytics</h2>
				<Card className="border-dashed p-8 flex flex-col items-center justify-center text-center">
					<div className="w-14 h-14 rounded-full bg-linear-to-br from-primary/10 to-accent/20 dark:from-primary/20 dark:to-accent/30 flex items-center justify-center mb-4">
						<TrendingUp className="w-7 h-7 text-primary/70 dark:text-foreground" />
					</div>
					<h3 className="text-base font-semibold text-foreground mb-1">
						No progress data yet
					</h3>
					<p className="text-sm text-muted-foreground max-w-md">
						Complete weighted workouts to see your weekly volume trends, muscle
						group balance, and personal records.
					</p>
				</Card>
			</div>
		);
	}

	return (
		<div className="mb-12">
			<h2 className="text-xl font-semibold mb-4">Progress &amp; Analytics</h2>
			<div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
				<WeeklyVolumeCard
					weeklyVolume={analytics.weeklyVolume}
					totalVolume30d={analytics.totalVolume30d}
					primaryWeightUnit={analytics.primaryWeightUnit}
				/>
				<MuscleGroupBalanceCard
					muscleGroupDistribution={analytics.muscleGroupDistribution}
				/>
				<PersonalRecordsCard
					personalRecords={analytics.personalRecords}
					onSelectExercise={setSelectedExercise}
				/>
			</div>

			{selectedExercise && (
				<ExerciseDetailModal
					exercise={selectedExercise}
					open
					onClose={() => setSelectedExercise(null)}
				/>
			)}
		</div>
	);
}

export default ProgressAnalytics;
