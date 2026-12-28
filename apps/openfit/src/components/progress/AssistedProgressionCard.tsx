import dayjs from "dayjs";
import { type ReactNode, useId } from "react";
import type {
	AssistedProgress,
	AssistedProgressExercise,
	AssistedProgressPoint,
} from "@/lib/api-types";
import { formatLoad, formatSetText } from "@/lib/exercise-metrics";
import { assistedProgressAxis } from "@/lib/signal-charts";
import { useMeasuredWidth } from "./use-measured-width";
import { ValuesDisclosure } from "./ValuesDisclosure";

const HEIGHT = 196;
const TOP = 12;
const BASE = 169;
const RIGHT_PAD = 10;
const INSET = 8;
/** Room for one character of a tick label at caption size. */
const TICK_CHARACTER = 6.5;

const SQUARE = "M-4-4h8v8h-8z";
const TRIANGLE = "M0-5 5 4-5 4z";
const INVERTED_TRIANGLE = "M0 5 5-4-5-4z";

/** How one exercise is drawn. The diamond stays reserved for personal records. */
type SeriesStyle = {
	/** Sets the text color, which the line and the marks take. */
	color: string;
	mark: string;
	hollow: boolean;
	dash?: string;
};

const UNASSISTED_STYLE: SeriesStyle = {
	color: "text-primary",
	mark: "M-4.5 0a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0z",
	hollow: false,
};
const ASSISTED_COLORS = ["text-chart-2", "text-chart-1", "text-foreground"];
const ASSISTED_MARKS = [
	{ mark: SQUARE, hollow: false },
	{ mark: TRIANGLE, hollow: false },
	{ mark: INVERTED_TRIANGLE, hollow: false },
	{ mark: SQUARE, hollow: true },
	{ mark: TRIANGLE, hollow: true },
	{ mark: INVERTED_TRIANGLE, hollow: true },
];
const ASSISTED_DASHES = ["7 5", "2 5", "10 4 2 4"];

/** Colors repeat after three assisted versions and marks after six, each time with another dash. */
function assistedStyle(index: number): SeriesStyle {
	const { length } = ASSISTED_COLORS;
	const round = Math.floor(index / length);
	return {
		...ASSISTED_MARKS[index % ASSISTED_MARKS.length],
		color: ASSISTED_COLORS[index % length],
		dash: ASSISTED_DASHES[(index + round) % ASSISTED_DASHES.length],
	};
}

type Series = {
	exercise: AssistedProgressExercise;
	name: string;
	style: SeriesStyle;
};

function toSeries(exercises: AssistedProgressExercise[]): Series[] {
	let assisted = 0;
	return exercises.map((exercise) => ({
		exercise,
		name: `${exercise.name}${exercise.archived ? " (archived)" : ""}`,
		style:
			exercise.loadType === "assisted"
				? assistedStyle(assisted++)
				: UNASSISTED_STYLE,
	}));
}

type PlottedPoint = AssistedProgressPoint & {
	series: Series;
	/** The set in words, such as `60 lb assist × 8`. */
	set: string;
	/** Its place on the scale, where assistance is below zero. */
	value: number;
};

function plotPoints(
	{ points, unit }: AssistedProgress,
	series: Series[],
): PlottedPoint[] {
	const byExercise = new Map(series.map((one) => [one.exercise.id, one]));
	return points.flatMap((point) => {
		const one = byExercise.get(point.exerciseId);
		if (!one) return [];
		const { loadType } = one.exercise;
		return {
			...point,
			series: one,
			set: formatSetText({ ...point, weightUnit: unit }, loadType),
			value: loadType === "assisted" ? -point.weight : point.weight,
		};
	});
}

function formatDay(date: string): string {
	return dayjs(date).format("MMM D, YYYY");
}

function formatTick(tick: number, unit: string): string {
	if (tick === 0) return "Body weight";
	return formatLoad(
		`${Math.abs(tick)} ${unit}`,
		tick < 0 ? "assisted" : "bodyweight",
	);
}

function Mark({
	style: { mark, hollow },
	x,
	y,
	pointId,
}: {
	style: SeriesStyle;
	x: number;
	y: number;
	pointId?: string;
}): ReactNode {
	return (
		<g transform={`translate(${x} ${y})`} data-point={pointId}>
			{/* Keeps the mark apart from the lines and marks it covers */}
			<path d={mark} className="fill-card stroke-card" strokeWidth={4} />
			<path
				d={mark}
				className={hollow ? "fill-card" : "fill-current"}
				stroke={hollow ? "currentColor" : undefined}
				strokeWidth={hollow ? 2 : undefined}
			/>
		</g>
	);
}

function ProgressionPlot({
	series,
	points,
	unit,
	label,
}: {
	series: Series[];
	points: PlottedPoint[];
	unit: string;
	label: string;
}): ReactNode {
	const [ref, width] = useMeasuredWidth<HTMLDivElement>(320);
	const axis = assistedProgressAxis(points.map((point) => point.value));
	const ticks = axis.ticks.map((value) => ({
		value,
		label: formatTick(value, unit),
	}));
	const left =
		Math.ceil(
			Math.max(...ticks.map((tick) => tick.label.length)) * TICK_CHARACTER,
		) + 8;
	const right = width - RIGHT_PAD;
	const start = Date.parse(points[0].date);
	const end = Date.parse(points[points.length - 1].date);
	const x = (date: string) =>
		start === end
			? (left + right) / 2
			: left +
				INSET +
				((Date.parse(date) - start) / (end - start)) *
					(right - left - INSET * 2);
	const y = (value: number) =>
		BASE - ((value - axis.min) / (axis.max - axis.min)) * (BASE - TOP);

	const first = dayjs(points[0].date);
	const last = dayjs(points[points.length - 1].date);
	const dateFormat = first.isSame(last, "year") ? "MMM D" : "MMM D, YYYY";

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
				{ticks.map((tick) => (
					<g key={tick.value}>
						<line
							data-zero={tick.value === 0 || undefined}
							x1={left}
							x2={right}
							y1={y(tick.value)}
							y2={y(tick.value)}
							className={tick.value === 0 ? "stroke-input" : "stroke-border"}
							strokeDasharray={tick.value === 0 ? undefined : "2 4"}
						/>
						<text
							data-tick
							x={left - 6}
							y={y(tick.value) + 4}
							textAnchor="end"
							className="fill-quiet-foreground"
						>
							{tick.label}
						</text>
					</g>
				))}
				{first.isSame(last, "day") ? null : (
					<text
						data-date
						// Centered under the first point, so both dates fit on a phone
						x={left + INSET}
						y={HEIGHT - 5}
						textAnchor="middle"
						className="fill-quiet-foreground"
					>
						{first.format(dateFormat)}
					</text>
				)}
				<text
					data-date
					x={right}
					y={HEIGHT - 5}
					textAnchor="end"
					className="fill-quiet-foreground"
				>
					{last.format(dateFormat)}
				</text>
				{/* The unassisted exercise comes first, and is drawn on top */}
				{[...series].reverse().map(({ exercise, style }) => {
					const own = points.filter(
						(point) => point.exerciseId === exercise.id,
					);
					return (
						<g key={exercise.id} className={style.color}>
							{own.length > 1 ? (
								<polyline
									data-line={exercise.id}
									points={own
										.map((point) => `${x(point.date)},${y(point.value)}`)
										.join(" ")}
									fill="none"
									stroke="currentColor"
									strokeWidth={2}
									strokeLinejoin="round"
									strokeDasharray={style.dash}
								/>
							) : null}
							{own.map((point) => (
								<Mark
									key={point.sessionId}
									pointId={`${point.sessionId} ${exercise.id}`}
									style={style}
									x={x(point.date)}
									y={y(point.value)}
								/>
							))}
						</g>
					);
				})}
			</svg>
		</div>
	);
}

function Legend({ series }: { series: Series[] }): ReactNode {
	return (
		<ul
			aria-label="Exercises charted"
			className="flex flex-wrap gap-x-4 gap-y-1 pt-3 text-tempo-caption text-muted-foreground"
		>
			{series.map(({ exercise, name, style }) => (
				<li key={exercise.id} className="flex min-w-0 items-center gap-2">
					<svg
						aria-hidden="true"
						viewBox="0 0 32 14"
						width={32}
						height={14}
						className={`shrink-0 ${style.color}`}
					>
						<line
							x1={0}
							x2={32}
							y1={7}
							y2={7}
							stroke="currentColor"
							strokeWidth={2}
							strokeDasharray={style.dash}
						/>
						<Mark style={style} x={16} y={7} />
					</svg>
					<span className="min-w-0 wrap-anywhere">{name}</span>
				</li>
			))}
		</ul>
	);
}

/** The plot in words: its range, each line from first to last set, and the latest set. */
function describePlot(
	series: Series[],
	points: PlottedPoint[],
	latest: PlottedPoint,
): string {
	const lines = series.map(({ exercise, name }) => {
		const own = points.filter((point) => point.exerciseId === exercise.id);
		const [first, last] = [own[0], own[own.length - 1]];
		return own.length === 1
			? `${name}: ${first.set}.`
			: `${name}: ${own.length} sets, from ${first.set} to ${last.set}.`;
	});
	return [
		`Assistance and added weight from ${formatDay(points[0].date)} to ${formatDay(latest.date)}.`,
		...lines,
		`Latest ${latest.set}, ${latest.series.name}, on ${formatDay(latest.date)}.`,
	].join(" ");
}

/**
 * Progress from the assisted versions of an exercise to the exercise itself:
 * one line each on a shared scale, where assistance lies below plain sets and
 * added weight above them.
 */
export function AssistedProgressionCard({
	progress,
}: {
	progress: AssistedProgress;
}): ReactNode {
	const headingId = useId();
	const series = toSeries(progress.exercises);
	const points = plotPoints(progress, series);
	const latest = points.at(-1);
	if (!latest) return null;

	return (
		<section
			aria-labelledby={headingId}
			className="min-w-0 rounded-well border border-border bg-card p-3"
		>
			<div className="mb-3">
				<h4 id={headingId} className="text-tempo-small font-bold">
					Assisted to unassisted progress
				</h4>
				<p className="text-tempo-caption text-muted-foreground">
					{`Least assistance or heaviest added weight per session · ${progress.unit}`}
				</p>
			</div>
			<div className="mb-3">
				<p className="text-tempo-caption text-muted-foreground">
					{`Latest set · ${formatDay(latest.date)}`}
				</p>
				<p className="text-tempo-title tempo-numeric">{latest.set}</p>
				<p className="text-tempo-caption text-muted-foreground wrap-anywhere">
					{latest.series.name}
				</p>
			</div>
			{points.length > 1 ? (
				<>
					<ProgressionPlot
						series={series}
						points={points}
						unit={progress.unit}
						label={describePlot(series, points, latest)}
					/>
					<Legend series={series} />
				</>
			) : (
				<p className="text-tempo-caption text-muted-foreground">
					One set so far. Log another session to see a trend.
				</p>
			)}
			<ValuesDisclosure
				label="Session values"
				headings={["Session date", "Exercise", "Set"]}
				rows={[...points].reverse().map((point) => ({
					key: `${point.sessionId} ${point.exerciseId}`,
					label: formatDay(point.date),
					cells: [
						<span key="exercise" className="wrap-anywhere">
							{point.series.name}
						</span>,
						<span key="set" className="ms-2 whitespace-nowrap">
							{point.set}
						</span>,
					],
				}))}
			/>
		</section>
	);
}
