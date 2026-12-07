import dayjs from "dayjs";
import { Award, History, Layers, Loader2, Trophy } from "lucide-react";
import { type ReactNode, useId } from "react";
import { EstimateProgressionCard } from "@/components/progress/EstimateProgressionCard";
import { PersonalRecordBadge } from "@/components/progress/PersonalRecordBadge";
import { formatLastSetHint } from "@/lib/exercise-metrics";
import { estimateSeries } from "@/lib/signal-charts";
import type {
	ExerciseHistoryResponse,
	ExercisePersonalBestRecord,
} from "@/lib/types";
import { SetType } from "@/lib/types";

function formatPersonalBestValue(
	record: ExercisePersonalBestRecord | null,
): string {
	if (!record) {
		return "—";
	}
	const formattedValue = record.value.toLocaleString();
	return record.unit ? `${formattedValue} ${record.unit}` : formattedValue;
}

function getSetBadgeLabel(type: string, normalIndex: number): string {
	switch (type) {
		case SetType.WARMUP:
			return "W";
		case SetType.DROPSET:
			return "D";
		case SetType.FAILURE:
			return "F";
		default:
			return String(normalIndex);
	}
}

export function ExerciseHistoryTab({
	history,
	isLoading,
	isError,
}: {
	history: ExerciseHistoryResponse | undefined;
	isLoading: boolean;
	isError: boolean;
}): ReactNode {
	const sessionsHeadingId = useId();
	if (isLoading) {
		return (
			<div
				className="flex flex-col items-center justify-center py-12 text-muted-foreground gap-2"
				role="status"
				aria-label="Loading exercise history"
			>
				<Loader2 className="h-6 w-6 animate-spin" />
				<p className="text-sm">Loading history...</p>
			</div>
		);
	}

	if (isError) {
		return (
			<div className="text-center py-12 rounded-lg border border-dashed bg-muted/20">
				<p className="text-sm font-medium text-destructive">
					Failed to load exercise history
				</p>
				<p className="text-xs text-muted-foreground mt-1">
					Please try again in a moment.
				</p>
			</div>
		);
	}

	if (!history || history.sessions.length === 0) {
		return (
			<div className="text-center py-12 rounded-lg border border-dashed bg-muted/20">
				<div className="w-10 h-10 rounded-full bg-muted/60 flex items-center justify-center mx-auto mb-3">
					<History className="h-5 w-5 text-muted-foreground" />
				</div>
				<h4 className="text-sm font-medium text-foreground">
					No workout history yet
				</h4>
				<p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
					Complete a workout with this exercise to track personal bests and
					progression over time.
				</p>
			</div>
		);
	}

	const { personalBests, sessions } = history;
	const chartUnit =
		personalBests.bestE1rm?.unit ?? personalBests.maxWeight?.unit ?? "";
	const series = estimateSeries(sessions, personalBests.bestE1rm);
	const recordSessionId = series.find((point) => point.isRecord)?.sessionId;

	return (
		<div className="space-y-5">
			{/* Personal Best Cards */}
			<div className="grid grid-cols-3 gap-2">
				<div className="rounded-lg bg-muted/50 p-3 space-y-1">
					<div className="flex items-center gap-1 text-[11px] text-muted-foreground">
						<Trophy className="h-3 w-3 shrink-0" />
						<span className="truncate">Max Weight</span>
					</div>
					<p className="text-sm font-semibold tempo-numeric truncate">
						{formatPersonalBestValue(personalBests.maxWeight)}
					</p>
					{personalBests.maxWeight && (
						<p className="text-[11px] text-muted-foreground">
							{dayjs(personalBests.maxWeight.date).format("MMM D, YYYY")}
						</p>
					)}
				</div>

				<div className="rounded-lg bg-muted/50 p-3 space-y-1">
					<div className="flex items-center gap-1 text-[11px] text-muted-foreground">
						<Award className="h-3 w-3 shrink-0" />
						<span className="truncate">Est. 1RM</span>
					</div>
					<p className="text-sm font-semibold tempo-numeric truncate">
						{formatPersonalBestValue(personalBests.bestE1rm)}
					</p>
					{personalBests.bestE1rm && (
						<p className="text-[11px] text-muted-foreground">
							{dayjs(personalBests.bestE1rm.date).format("MMM D, YYYY")}
						</p>
					)}
				</div>

				<div className="rounded-lg bg-muted/50 p-3 space-y-1">
					<div className="flex items-center gap-1 text-[11px] text-muted-foreground">
						<Layers className="h-3 w-3 shrink-0" />
						<span className="truncate">Best Set Volume</span>
					</div>
					<p className="text-sm font-semibold tempo-numeric truncate">
						{formatPersonalBestValue(personalBests.bestSetVolume)}
					</p>
					{personalBests.bestSetVolume && (
						<p className="text-[11px] text-muted-foreground">
							{dayjs(personalBests.bestSetVolume.date).format("MMM D, YYYY")}
						</p>
					)}
				</div>
			</div>

			<EstimateProgressionCard
				series={series}
				record={personalBests.bestE1rm}
				unit={chartUnit}
			/>

			<section aria-labelledby={sessionsHeadingId} className="space-y-3">
				<div className="flex items-center justify-between">
					<h4 id={sessionsHeadingId} className="text-sm font-medium">
						Recent sessions
					</h4>
					<span className="text-xs text-muted-foreground">
						{personalBests.totalSessions}{" "}
						{personalBests.totalSessions === 1 ? "session" : "sessions"} total
					</span>
				</div>

				<ol className="space-y-2.5">
					{sessions.map((session) => {
						let normalSetCount = 0;
						return (
							<li
								key={session.sessionId}
								className="rounded-lg border border-border/60 bg-card p-3 space-y-2"
							>
								<div className="flex items-center justify-between gap-2">
									<span className="text-sm font-medium truncate">
										{session.sessionName}
									</span>
									<span className="text-xs text-muted-foreground shrink-0">
										{dayjs(session.date).format("MMM D, YYYY")}
									</span>
								</div>
								{recordSessionId === session.sessionId ? (
									<PersonalRecordBadge>Est. 1RM PR</PersonalRecordBadge>
								) : null}
								<ul className="space-y-1">
									{session.sets.map((set) => {
										if (set.type === SetType.NORMAL) {
											normalSetCount += 1;
										}
										const badgeLabel = getSetBadgeLabel(
											set.type,
											normalSetCount,
										);
										return (
											<li
												key={set.id}
												className="flex items-center gap-2 text-xs text-muted-foreground tempo-numeric"
											>
												<span className="w-5 h-5 rounded bg-muted flex items-center justify-center text-[10px] font-medium text-foreground shrink-0">
													{badgeLabel}
												</span>
												<span className="text-foreground">
													{formatLastSetHint(set)}
												</span>
											</li>
										);
									})}
								</ul>
							</li>
						);
					})}
				</ol>
			</section>
		</div>
	);
}
