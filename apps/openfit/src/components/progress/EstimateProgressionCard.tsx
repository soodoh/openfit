import dayjs from "dayjs";
import { type ReactNode, useId } from "react";
import type { ExercisePersonalBestRecord } from "@/lib/api-types";
import { type EstimatePoint, estimateAxis } from "@/lib/signal-charts";
import { ChartEmptyState } from "./ChartEmptyState";
import { useMeasuredWidth } from "./use-measured-width";
import { ValuesDisclosure } from "./ValuesDisclosure";

const HEIGHT = 156;
const TOP = 12;
const BASE = 129;
const LEFT = 40;
const RIGHT_PAD = 10;
const INSET = 6;

const numberFormat = new Intl.NumberFormat("en-US", {
	maximumFractionDigits: 1,
});

function formatDay(date: string): string {
	return dayjs(date).format("MMM D, YYYY");
}

function withUnit(value: number, unit: string): string {
	const formatted = numberFormat.format(value);
	return unit ? `${formatted} ${unit}` : formatted;
}

type Estimated = EstimatePoint & { estimate: number };

function EstimatePlot({
	series,
	estimates,
	label,
}: {
	series: EstimatePoint[];
	estimates: Estimated[];
	label: string;
}): ReactNode {
	const [ref, width] = useMeasuredWidth<HTMLDivElement>(320);
	const right = width - RIGHT_PAD;
	const axis = estimateAxis(estimates.map((point) => point.estimate));
	const start = Date.parse(series[0].date);
	const end = Date.parse(series[series.length - 1].date);
	const x = (date: string) =>
		start === end
			? (LEFT + right) / 2
			: LEFT +
				INSET +
				((Date.parse(date) - start) / (end - start)) *
					(right - LEFT - INSET * 2);
	const y = (value: number) =>
		BASE - ((value - axis.min) / (axis.max - axis.min)) * (BASE - TOP);

	// Straight segments between consecutive estimates; a session without an
	// estimate breaks the line.
	const segments: {
		key: string;
		x1: number;
		y1: number;
		x2: number;
		y2: number;
	}[] = [];
	let prior: Estimated | null = null;
	for (const point of series) {
		if (point.estimate === null) {
			prior = null;
			continue;
		}
		if (prior) {
			segments.push({
				key: `${prior.sessionId}-${point.sessionId}`,
				x1: x(prior.date),
				y1: y(prior.estimate),
				x2: x(point.date),
				y2: y(point.estimate),
			});
		}
		prior = point as Estimated;
	}

	return (
		<div ref={ref}>
			<svg
				role="img"
				aria-label={label}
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
							className={tick === axis.min ? "stroke-input" : "stroke-border"}
							strokeDasharray={tick === axis.min ? undefined : "2 4"}
						/>
						<text
							data-tick
							x={LEFT - 6}
							y={y(tick) + 4}
							textAnchor="end"
							className="fill-quiet-foreground"
						>
							{numberFormat.format(tick)}
						</text>
					</g>
				))}
				<text
					x={LEFT}
					y={HEIGHT - 5}
					textAnchor="start"
					className="fill-quiet-foreground"
				>
					{dayjs(series[0].date).format("MMM D")}
				</text>
				<text
					x={right}
					y={HEIGHT - 5}
					textAnchor="end"
					className="fill-quiet-foreground"
				>
					{dayjs(series[series.length - 1].date).format("MMM D")}
				</text>
				{segments.map((segment) => (
					<line
						key={segment.key}
						data-segment
						x1={segment.x1}
						y1={segment.y1}
						x2={segment.x2}
						y2={segment.y2}
						className="stroke-primary"
						strokeWidth={2}
						strokeLinecap="round"
					/>
				))}
				{estimates.map((point) => {
					const cx = x(point.date);
					const cy = y(point.estimate);
					if (point.isRecord) {
						return (
							<g key={point.sessionId}>
								<circle cx={cx} cy={cy} r={8} className="fill-card" />
								<path
									data-point={point.sessionId}
									data-record={point.sessionId}
									d={`M${cx} ${cy - 6}l6 6-6 6-6-6z`}
									className="fill-progress-fg"
								/>
							</g>
						);
					}
					return (
						<circle
							key={point.sessionId}
							data-point={point.sessionId}
							cx={cx}
							cy={cy}
							r={3}
							className="fill-primary"
						/>
					);
				})}
			</svg>
		</div>
	);
}

/**
 * Per-session estimated one-rep maxes on a dated line. Sessions without an
 * estimate stay in the values list as gaps, and the PR is marked only when the
 * session that holds it is among the returned sessions.
 */
export function EstimateProgressionCard({
	series,
	record,
	unit,
}: {
	/** Chronological series from `estimateSeries`. */
	series: EstimatePoint[];
	record: ExercisePersonalBestRecord | null;
	unit: string;
}): ReactNode {
	const headingId = useId();
	const estimates = series.filter(
		(point): point is Estimated => point.estimate !== null,
	);
	const latest = estimates[estimates.length - 1];
	const plottedRecord = estimates.find((point) => point.isRecord);
	const missing = series.length - estimates.length;

	let body: ReactNode;
	if (!latest) {
		body = (
			<ChartEmptyState title="No weighted estimates yet">
				Your sessions are still listed in Recent sessions.
			</ChartEmptyState>
		);
	} else {
		const recordText = record
			? `Est. 1RM PR ${withUnit(record.value, unit)} · ${formatDay(record.date)}${plottedRecord ? "" : " · earlier than the sessions shown"}`
			: null;
		const label = [
			`Estimated 1RM${unit ? ` in ${unit}` : ""} across ${series.length} sessions from ${formatDay(series[0].date)} to ${formatDay(series[series.length - 1].date)}.`,
			`Latest ${withUnit(latest.estimate, unit)} on ${formatDay(latest.date)}.`,
			missing > 0
				? `${missing} ${missing === 1 ? "session" : "sessions"} without an estimate.`
				: null,
			plottedRecord && record
				? `Est. 1RM PR ${withUnit(record.value, unit)} on ${formatDay(record.date)}.`
				: null,
		]
			.filter(Boolean)
			.join(" ");
		body = (
			<>
				<div className="mb-3">
					<p className="text-tempo-caption text-muted-foreground">
						{`Latest estimate · ${formatDay(latest.date)}`}
					</p>
					<p className="text-tempo-title tempo-numeric">
						{withUnit(latest.estimate, unit)}
					</p>
				</div>
				{estimates.length > 1 ? (
					<EstimatePlot series={series} estimates={estimates} label={label} />
				) : null}
				<div className="flex flex-wrap gap-x-3 gap-y-1 pt-3 text-tempo-caption text-muted-foreground tempo-numeric">
					{estimates.length === 1 ? (
						<p>One estimate. Log another to see a trend.</p>
					) : null}
					{recordText ? (
						<p className="inline-flex items-center gap-1.5">
							{plottedRecord ? (
								<span
									aria-hidden="true"
									className="inline-block h-2 w-2 rotate-45 bg-progress-fg"
								/>
							) : null}
							<span>{recordText}</span>
						</p>
					) : null}
				</div>
				<ValuesDisclosure
					label="Session estimates"
					headings={["Session date", unit ? `Est. 1RM (${unit})` : "Est. 1RM"]}
					rows={[...series].reverse().map((point) => ({
						key: point.sessionId,
						label: `${formatDay(point.date)}${point.isRecord ? " · PR" : ""}`,
						cells: [
							point.estimate === null
								? "No estimate"
								: numberFormat.format(point.estimate),
						],
					}))}
				/>
			</>
		);
	}

	return (
		<section
			aria-labelledby={headingId}
			className="min-w-0 rounded-well border border-border bg-card p-3"
		>
			<div className="mb-3">
				<h4 id={headingId} className="text-tempo-small font-bold">
					Est. 1RM progression
				</h4>
				<p className="text-tempo-caption text-muted-foreground">
					{["Estimated one-rep max", unit].filter(Boolean).join(" · ")}
				</p>
			</div>
			{body}
		</section>
	);
}
