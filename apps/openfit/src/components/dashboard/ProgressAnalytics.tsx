import dayjs from "dayjs";
import { TrendingUp } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { ExerciseDetailModal } from "@/components/exercises/ExerciseDetailModal";
import { MuscleGroupBalanceCard } from "@/components/progress/MuscleGroupBalanceCard";
import { PersonalRecordBadge } from "@/components/progress/PersonalRecordBadge";
import { WeeklyVolumeCard } from "@/components/progress/WeeklyVolumeCard";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useQueryRetry, type ViewQuery } from "@/hooks/use-inline-retry";
import { formatRepsRecord } from "@/lib/exercise-metrics";
import type {
	DashboardAnalytics,
	PersonalRecordItem,
	PersonalRecordMetric,
} from "@/lib/types";

type RecordRow = {
	key: string;
	label: string;
	value: string;
	date: string;
	sessionId: string;
};

const numberFormat = new Intl.NumberFormat("en-US", {
	maximumFractionDigits: 1,
});

function formatWeight(value: number, unit: string): string {
	const formatted = numberFormat.format(value);
	return unit ? `${formatted} ${unit}` : formatted;
}

function ProgressAnalyticsSkeleton(): ReactNode {
	return (
		<div
			className="@container mb-12"
			role="status"
			aria-busy="true"
			aria-label="Loading analytics"
		>
			<div className="h-7 w-48 bg-muted rounded animate-pulse mb-4" />
			<div className="grid grid-cols-1 @3xl:grid-cols-12 gap-4">
				<Card className="p-5 @3xl:col-span-7">
					<div className="h-5 w-36 bg-muted rounded animate-pulse mb-2" />
					<div className="h-4 w-48 bg-muted rounded animate-pulse mb-6" />
					<div className="h-40 w-full bg-muted rounded animate-pulse" />
				</Card>
				<Card className="p-5 @3xl:col-span-5">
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
				<Card className="p-5 @3xl:col-span-12">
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

/** The rows to show for a record, one per metric. Only an exercise's own kind of metric is there. */
function recordRows(record: PersonalRecordItem): RecordRow[] {
	const weightRow = (
		key: string,
		label: string,
		{ value, date, sessionId, reps }: PersonalRecordMetric & { reps?: number },
	): RecordRow => {
		const weight = formatWeight(value, record.unit);
		return {
			key,
			label,
			value: reps === undefined ? weight : `${weight} × ${reps}`,
			date,
			sessionId,
		};
	};
	switch (record.loadType) {
		case "external":
			return [
				weightRow("heaviestWeight", "Heaviest weight", record.heaviestWeight),
				weightRow("estimated1RM", "Est. 1RM", record.estimated1RM),
				weightRow("setVolume", "Set volume", record.setVolume),
			];
		case "assisted":
			return [
				weightRow(
					"leastAssistance",
					"Least assistance",
					record.leastAssistance,
				),
			];
		case "bodyweight": {
			const { heaviestAddedWeight, mostReps, unit } = record;
			const rows: RecordRow[] = [];
			if (heaviestAddedWeight) {
				rows.push(
					weightRow(
						"heaviestAddedWeight",
						"Heaviest added weight",
						heaviestAddedWeight,
					),
				);
			}
			if (mostReps) {
				rows.push({
					key: "mostReps",
					label: "Most reps",
					value: formatRepsRecord(mostReps, unit),
					date: mostReps.date,
					sessionId: mostReps.sessionId,
				});
			}
			return rows;
		}
	}
}

function PersonalRecordsCard({
	personalRecords,
	onSelectExercise,
}: {
	personalRecords: PersonalRecordItem[];
	onSelectExercise: (exercise: { id: string; name: string }) => void;
}): ReactNode {
	const headingId = useId();
	return (
		<Card
			role="region"
			aria-labelledby={headingId}
			className="p-4 @3xl:col-span-12"
		>
			<div className="mb-3">
				<h3 id={headingId} className="text-tempo-body font-bold">
					Personal records
				</h3>
				<p className="text-tempo-caption text-muted-foreground">
					All-time best lifts across completed workouts
				</p>
			</div>

			{personalRecords.length === 0 ? (
				<div className="rounded-inset bg-muted px-3 py-4 text-tempo-small text-muted-foreground">
					<p className="font-semibold text-foreground">
						No personal records yet
					</p>
					<p>Complete sets to start tracking personal records.</p>
				</div>
			) : (
				<div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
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
							className="tempo-focus flex min-h-11 w-full flex-col gap-2 rounded-control border border-border bg-background p-3 text-left transition-colors hover:bg-muted"
						>
							<div className="flex min-w-0 items-center gap-2">
								<PersonalRecordBadge className="shrink-0" />
								<p className="truncate text-tempo-small font-semibold">
									{record.exerciseName}
								</p>
							</div>
							<dl className="grid gap-1 border-t border-border/60 pt-2 text-tempo-caption">
								{recordRows(record).map(
									({ key, label, value, date, sessionId }) => (
										<div
											key={key}
											data-record-metric={key}
											data-session-id={sessionId}
											className="flex flex-wrap items-baseline justify-between gap-x-2"
										>
											<dt className="text-muted-foreground">{label}</dt>
											<dd className="tempo-numeric text-right">
												<span className="font-semibold text-foreground">
													{value}
												</span>{" "}
												<span className="text-muted-foreground">
													· {dayjs(date).format("MMM D, YYYY")}
												</span>
											</dd>
										</div>
									),
								)}
							</dl>
						</button>
					))}
				</div>
			)}
		</Card>
	);
}

function ProgressMessage({
	title,
	children,
	action,
}: {
	title: string;
	children: ReactNode;
	action?: ReactNode;
}): ReactNode {
	return (
		<Card className="border-dashed p-8 flex flex-col items-center justify-center text-center">
			<div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mb-4">
				<TrendingUp className="w-7 h-7 text-primary" aria-hidden="true" />
			</div>
			<h3 className="text-base font-semibold text-foreground mb-1">{title}</h3>
			<p className="text-sm text-muted-foreground max-w-md">{children}</p>
			{action}
		</Card>
	);
}

export function ProgressAnalytics({
	query,
}: {
	query: ViewQuery<DashboardAnalytics>;
}): ReactNode {
	const [selectedExercise, setSelectedExercise] = useState<{
		id: string;
		name: string;
	} | null>(null);
	const headingRef = useRef<HTMLHeadingElement>(null);
	const { shown, busy, retryRef, retry } = useQueryRetry(query, {
		focusRef: headingRef,
	});
	// Pending also covers a first load paused offline, which isLoading does not
	const { data: analytics, isPending } = query;

	if (isPending && !shown) {
		return <ProgressAnalyticsSkeleton />;
	}

	const hasAnalyticsData =
		analytics !== undefined &&
		(analytics.weeklyVolume.some((bucket) => bucket.volume > 0) ||
			analytics.muscleGroupDistribution.length > 0 ||
			analytics.personalRecords.length > 0);

	let content: ReactNode;
	if (shown) {
		content = (
			<ProgressMessage
				title="Couldn't load progress"
				action={
					<Button
						ref={retryRef}
						variant="outline"
						className="mt-4"
						aria-disabled={busy}
						onClick={() => void retry()}
					>
						Try again
					</Button>
				}
			>
				Your workouts are safe. Check your connection and try again.
			</ProgressMessage>
		);
	} else if (!analytics || !hasAnalyticsData) {
		content = (
			<ProgressMessage title="No progress data yet">
				Complete workouts to see your weekly volume trends, muscle group
				balance, and personal records.
			</ProgressMessage>
		);
	} else {
		// Columns follow the space given, so the cards stack beside Recent workouts.
		content = (
			<div className="grid grid-cols-1 @3xl:grid-cols-12 gap-4">
				<WeeklyVolumeCard
					weeklyVolume={analytics.weeklyVolume}
					totalVolume30d={analytics.totalVolume30d}
					unit={analytics.primaryWeightUnit}
					className="@3xl:col-span-7"
				/>
				<MuscleGroupBalanceCard
					muscleGroupDistribution={analytics.muscleGroupDistribution}
					className="@3xl:col-span-5"
				/>
				<PersonalRecordsCard
					personalRecords={analytics.personalRecords}
					onSelectExercise={setSelectedExercise}
				/>
			</div>
		);
	}

	return (
		<div className="@container mb-12">
			{/* Stays through every state, so focus can rest on it after a retry. */}
			<h2
				ref={headingRef}
				tabIndex={-1}
				className="tempo-focus text-xl font-semibold mb-4"
			>
				Progress &amp; Analytics
			</h2>
			{content}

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
