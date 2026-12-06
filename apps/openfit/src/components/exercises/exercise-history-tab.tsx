import dayjs from "dayjs";
import {
	Award,
	History,
	Layers,
	Loader2,
	TrendingUp,
	Trophy,
} from "lucide-react";
import type { ReactNode } from "react";
import { formatLastSetHint } from "@/lib/exercise-metrics";
import type {
	ExerciseHistoryResponse,
	ExerciseHistorySessionDto,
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

function ProgressionChart({
	sessions,
	unit,
}: {
	sessions: ExerciseHistorySessionDto[];
	unit: string;
}): ReactNode {
	// Sessions arrive newest-first; plot chronologically oldest -> newest
	const points = [...sessions]
		.reverse()
		.map((session) => ({
			sessionId: session.sessionId,
			date: session.date,
			value: session.bestE1rm > 0 ? session.bestE1rm : session.bestWeight,
		}))
		.filter((point) => point.value > 0);

	if (points.length < 2) {
		return null;
	}

	const width = 320;
	const height = 104;
	const padX = 16;
	const padY = 14;
	const plotWidth = width - padX * 2;
	const plotHeight = height - padY * 2;

	const values = points.map((p) => p.value);
	const minValue = Math.min(...values);
	const maxValue = Math.max(...values);
	const valueRange = maxValue - minValue;

	const coords = points.map((point, index) => {
		const x = padX + (index / (points.length - 1)) * plotWidth;
		const normalizedY =
			valueRange === 0 ? 0.5 : (point.value - minValue) / valueRange;
		const y = padY + plotHeight - normalizedY * plotHeight;
		return { ...point, x, y };
	});

	const polylinePoints = coords
		.map((coord) => `${coord.x.toFixed(1)},${coord.y.toFixed(1)}`)
		.join(" ");

	const firstDate = dayjs(points[0].date).format("MMM D");
	const lastDate = dayjs(points[points.length - 1].date).format("MMM D");
	const unitSuffix = unit ? ` ${unit}` : "";

	return (
		<div className="rounded-lg border border-border/60 bg-muted/20 p-3 space-y-2">
			<div className="flex items-center justify-between text-xs">
				<span className="font-medium text-foreground flex items-center gap-1.5">
					<TrendingUp className="h-3.5 w-3.5 text-muted-foreground" />
					Est. 1RM Progression
				</span>
				<span className="text-muted-foreground lining-nums tabular-nums">
					{minValue.toLocaleString()}
					{unitSuffix} – {maxValue.toLocaleString()}
					{unitSuffix}
				</span>
			</div>
			<svg
				role="img"
				aria-label={`Estimated 1RM progression across ${points.length} sessions, from ${minValue}${unitSuffix} to ${maxValue}${unitSuffix}`}
				viewBox={`0 0 ${width} ${height}`}
				className="w-full h-24 overflow-visible"
			>
				<line
					x1={padX}
					y1={padY}
					x2={width - padX}
					y2={padY}
					stroke="currentColor"
					strokeOpacity={0.12}
					strokeDasharray="3 3"
				/>
				<line
					x1={padX}
					y1={height - padY}
					x2={width - padX}
					y2={height - padY}
					stroke="currentColor"
					strokeOpacity={0.12}
					strokeDasharray="3 3"
				/>
				<polyline
					fill="none"
					stroke="hsl(var(--chart-1))"
					strokeWidth={2.25}
					strokeLinecap="round"
					strokeLinejoin="round"
					points={polylinePoints}
				/>
				{coords.map((coord) => (
					<circle
						key={coord.sessionId}
						cx={coord.x}
						cy={coord.y}
						r={3.5}
						fill="hsl(var(--chart-1))"
						stroke="var(--background)"
						strokeWidth={1.5}
					/>
				))}
			</svg>
			<div className="flex items-center justify-between text-[11px] text-muted-foreground">
				<span>{firstDate}</span>
				<span>{lastDate}</span>
			</div>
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

	return (
		<div className="space-y-5">
			{/* Personal Best Cards */}
			<div className="grid grid-cols-3 gap-2">
				<div className="rounded-lg bg-muted/50 p-3 space-y-1">
					<div className="flex items-center gap-1 text-[11px] text-muted-foreground">
						<Trophy className="h-3 w-3 shrink-0" />
						<span className="truncate">Max Weight</span>
					</div>
					<p className="text-sm font-semibold lining-nums tabular-nums truncate">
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
					<p className="text-sm font-semibold lining-nums tabular-nums truncate">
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
					<p className="text-sm font-semibold lining-nums tabular-nums truncate">
						{formatPersonalBestValue(personalBests.bestSetVolume)}
					</p>
					{personalBests.bestSetVolume && (
						<p className="text-[11px] text-muted-foreground">
							{dayjs(personalBests.bestSetVolume.date).format("MMM D, YYYY")}
						</p>
					)}
				</div>
			</div>

			{/* Progression Sparkline Chart */}
			<ProgressionChart sessions={sessions} unit={chartUnit} />

			{/* Past Sessions List */}
			<div className="space-y-3">
				<div className="flex items-center justify-between">
					<h4 className="text-sm font-medium">Recent Sessions</h4>
					<span className="text-xs text-muted-foreground">
						{personalBests.totalSessions}{" "}
						{personalBests.totalSessions === 1 ? "session" : "sessions"} total
					</span>
				</div>

				<div className="space-y-2.5">
					{sessions.map((session) => {
						let normalSetCount = 0;
						return (
							<div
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
												className="flex items-center gap-2 text-xs text-muted-foreground lining-nums tabular-nums"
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
							</div>
						);
					})}
				</div>
			</div>
		</div>
	);
}
