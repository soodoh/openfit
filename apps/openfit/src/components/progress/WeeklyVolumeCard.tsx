import { type ReactNode, useId } from "react";
import { Card } from "@/components/ui/Card";
import type { WeeklyVolumeBucket } from "@/lib/api-types";
import {
	formatCompactNumber,
	peakWeekIndex,
	volumeAxis,
} from "@/lib/signal-charts";
import { cn } from "@/lib/utils";
import { ChartEmptyState } from "./ChartEmptyState";
import { useMeasuredWidth } from "./use-measured-width";
import { ValuesDisclosure } from "./ValuesDisclosure";

const HEIGHT = 146;
const TOP = 12;
const BASE = 120;
const LEFT = 40;
const RIGHT_PAD = 5;
// Room for a "Mar 30"-style date at caption size.
const DATE_LABEL_WIDTH = 44;

function plural(count: number, word: string): string {
	return `${count} ${count === 1 ? word : `${word}s`}`;
}

const numberFormat = new Intl.NumberFormat("en-US", {
	maximumFractionDigits: 1,
});

function withUnit(value: number, unit: string): string {
	const formatted = numberFormat.format(value);
	return unit ? `${formatted} ${unit}` : formatted;
}

function WeeklyVolumePlot({
	weeks,
	unit,
	peakIndex,
}: {
	weeks: WeeklyVolumeBucket[];
	unit: string;
	peakIndex: number;
}): ReactNode {
	const [ref, width] = useMeasuredWidth<HTMLDivElement>(320);
	const right = width - RIGHT_PAD;
	const axis = volumeAxis(weeks[peakIndex].volume);
	const y = (value: number) => BASE - (value / axis.max) * (BASE - TOP);
	const slot = (right - LEFT) / weeks.length;
	const barWidth = Math.max(4, Math.min(26, slot - 7));
	const x = (index: number) => LEFT + slot * (index + 0.5);
	const end = weeks.length - 1;
	// Thin dates from the current week back rather than shrinking the text.
	const labelStep = Math.max(1, Math.ceil(DATE_LABEL_WIDTH / slot));
	const current = weeks[end];
	const peak = weeks[peakIndex];
	const unitPart = unit ? ` in ${unit}` : "";

	return (
		<div ref={ref}>
			<svg
				role="img"
				aria-label={`Weekly volume${unitPart} for ${plural(weeks.length, "week")} from ${weeks[0].label} to ${current.label}. This week ${withUnit(current.volume, unit)}. Peak week ${peak.label}, ${withUnit(peak.volume, unit)}.`}
				viewBox={`0 0 ${width} ${HEIGHT}`}
				width="100%"
				height={HEIGHT}
				className="block overflow-visible text-tempo-caption tempo-numeric"
			>
				{axis.ticks.map((tick) => (
					<g key={tick}>
						<line
							x1={LEFT}
							x2={right}
							y1={y(tick)}
							y2={y(tick)}
							className="stroke-border"
							strokeDasharray={tick === 0 ? undefined : "2 4"}
						/>
						<text
							data-tick
							x={LEFT - 6}
							y={y(tick) + 4}
							textAnchor="end"
							className="fill-quiet-foreground"
						>
							{formatCompactNumber(tick)}
						</text>
					</g>
				))}
				{weeks.map((week, index) => {
					const isCurrent = index === end;
					const center = x(index);
					if (week.volume === 0) {
						return (
							<line
								key={week.weekStart}
								data-week={week.weekStart}
								data-mark="zero"
								x1={center - 4}
								x2={center + 4}
								y1={BASE}
								y2={BASE}
								className="stroke-primary"
								strokeWidth={2}
								strokeLinecap="round"
							/>
						);
					}
					const height = BASE - y(week.volume);
					const outlined = isCurrent && height >= 4;
					return (
						<rect
							key={week.weekStart}
							data-week={week.weekStart}
							data-mark={isCurrent ? "current" : "bar"}
							x={center - barWidth / 2}
							y={y(week.volume)}
							width={barWidth}
							height={height}
							rx={Math.min(2, height / 2)}
							className={outlined ? "fill-card stroke-primary" : "fill-primary"}
							strokeWidth={outlined ? 2 : undefined}
						/>
					);
				})}
				{weeks.map((week, index) =>
					(end - index) % labelStep === 0 ? (
						<text
							key={week.weekStart}
							data-week-label
							x={Math.min(
								Math.max(x(index), LEFT + DATE_LABEL_WIDTH / 2),
								right - DATE_LABEL_WIDTH / 2,
							)}
							y={HEIGHT - 5}
							textAnchor="middle"
							className={
								index === end
									? "fill-foreground font-extrabold"
									: "fill-quiet-foreground"
							}
						>
							{week.label}
						</text>
					) : null,
				)}
			</svg>
		</div>
	);
}

export function WeeklyVolumeCard({
	weeklyVolume,
	totalVolume30d,
	unit,
	className,
}: {
	weeklyVolume: WeeklyVolumeBucket[];
	totalVolume30d: number;
	/** Reported weight unit; omitted from labels when empty. */
	unit: string;
	className?: string;
}): ReactNode {
	const headingId = useId();
	const peakIndex = peakWeekIndex(weeklyVolume);
	const end = weeklyVolume.length - 1;
	const current = weeklyVolume[end];
	const totalSessions = weeklyVolume.reduce(
		(sum, week) => sum + week.sessions,
		0,
	);
	const hint = [
		"Weight × reps",
		unit,
		`last ${plural(weeklyVolume.length, "week")}`,
	]
		.filter(Boolean)
		.join(" · ");

	let body: ReactNode;
	if (peakIndex < 0 || !current) {
		body = (
			<ChartEmptyState title="No weighted volume in this period">
				{totalSessions > 0
					? `${plural(totalSessions, "completed session")} had no weighted sets.`
					: "Finish a workout with weighted sets to see weekly volume here."}
			</ChartEmptyState>
		);
	} else {
		body = (
			<>
				<WeeklyVolumePlot
					weeks={weeklyVolume}
					unit={unit}
					peakIndex={peakIndex}
				/>
				<div className="flex flex-wrap gap-x-3 gap-y-1 pt-3 text-tempo-caption text-muted-foreground tempo-numeric">
					<p>
						<span>This week</span>{" "}
						<span className="text-foreground">
							{`${withUnit(current.volume, unit)} · ${plural(current.sessions, "session")}`}
						</span>
					</p>
					<p>
						<span>{`Peak week · ${weeklyVolume[peakIndex].label}`}</span>{" "}
						<span className="text-foreground">
							{withUnit(weeklyVolume[peakIndex].volume, unit)}
						</span>
					</p>
				</div>
				<ValuesDisclosure
					label="Weekly values"
					headings={[
						"Week of",
						unit ? `Volume (${unit})` : "Volume",
						"Sessions",
						"Sets",
					]}
					rows={weeklyVolume.map((week, index) => ({
						key: week.weekStart,
						label: [
							week.label,
							index === peakIndex ? "Peak week" : null,
							index === end ? "This week" : null,
						]
							.filter(Boolean)
							.join(" · "),
						cells: [numberFormat.format(week.volume), week.sessions, week.sets],
					}))}
				/>
			</>
		);
	}

	return (
		<Card
			role="region"
			aria-labelledby={headingId}
			className={cn("flex min-w-0 flex-col p-4", className)}
		>
			<div className="mb-3 flex flex-wrap items-start justify-between gap-2">
				<div>
					<h3 id={headingId} className="text-tempo-body font-bold">
						Weekly volume
					</h3>
					<p className="text-tempo-caption text-muted-foreground">{hint}</p>
				</div>
				<div className="text-right">
					<p className="text-tempo-caption text-muted-foreground">
						30-day volume
					</p>
					<p className="text-tempo-title tempo-numeric">
						{withUnit(totalVolume30d, unit)}
					</p>
				</div>
			</div>
			{body}
		</Card>
	);
}
