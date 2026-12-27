import dayjs from "dayjs";
import {
	Award,
	History,
	Layers,
	Loader2,
	type LucideIcon,
	Trophy,
} from "lucide-react";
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

function PersonalBestCard({
	icon: Icon,
	label,
	record,
	reps,
}: {
	icon: LucideIcon;
	label: string;
	record: ExercisePersonalBestRecord | null;
	/** Shown after the value when the record includes its reps. */
	reps?: number;
}): ReactNode {
	return (
		<div className="rounded-lg bg-muted/50 p-3 space-y-1">
			<div className="flex items-center gap-1 text-[11px] text-muted-foreground">
				<Icon className="h-3 w-3 shrink-0" />
				<span className="truncate">{label}</span>
			</div>
			<p className="text-sm font-semibold tempo-numeric truncate">
				{formatPersonalBestValue(record)}
				{reps === undefined ? null : ` × ${reps}`}
			</p>
			{record && (
				<p className="text-[11px] text-muted-foreground">
					{dayjs(record.date).format("MMM D, YYYY")}
				</p>
			)}
		</div>
	);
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
	const leastAssistanceSessionId =
		personalBests.loadType === "assisted"
			? personalBests.leastAssistance?.sessionId
			: undefined;

	return (
		<div className="space-y-5">
			{personalBests.loadType === "assisted" ? (
				<PersonalBestCard
					icon={Trophy}
					label="Least Assistance"
					record={personalBests.leastAssistance}
					reps={personalBests.leastAssistance?.reps}
				/>
			) : (
				<>
					<div className="grid grid-cols-3 gap-2">
						<PersonalBestCard
							icon={Trophy}
							label="Max Weight"
							record={personalBests.maxWeight}
						/>
						<PersonalBestCard
							icon={Award}
							label="Est. 1RM"
							record={personalBests.bestE1rm}
						/>
						<PersonalBestCard
							icon={Layers}
							label="Best Set Volume"
							record={personalBests.bestSetVolume}
						/>
					</div>
					<EstimateProgressionCard
						series={estimateSeries(sessions)}
						record={personalBests.bestE1rm}
						unit={
							personalBests.bestE1rm?.unit ??
							personalBests.maxWeight?.unit ??
							""
						}
					/>
				</>
			)}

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
								{session.holdsE1rmRecord ? (
									<PersonalRecordBadge>Est. 1RM PR</PersonalRecordBadge>
								) : null}
								{session.sessionId === leastAssistanceSessionId ? (
									<PersonalRecordBadge>Least Assistance PR</PersonalRecordBadge>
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
