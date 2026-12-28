import type { ExerciseHistorySessionDto } from "./api-types";

// Presentation helpers for the Signal charts: scales, compact labels and the
// per-session estimate series. They never change the analytics calculations.

const NICE_MULTIPLIERS = [1, 2, 2.5, 5, 10];

function roundFloat(value: number): number {
	return Number(value.toPrecision(12));
}

/** A round step that splits `span` into about three intervals. */
function niceStep(span: number): number {
	const estimate = span / 3;
	const scale = 10 ** Math.floor(Math.log10(estimate));
	const multiplier =
		NICE_MULTIPLIERS.find((n) => n * scale >= estimate) ?? NICE_MULTIPLIERS[4];
	return roundFloat(multiplier * scale);
}

function ticksBetween(min: number, max: number, step: number): number[] {
	const count = Math.round((max - min) / step);
	return Array.from({ length: count + 1 }, (_, i) =>
		roundFloat(min + i * step),
	);
}

export type LinearAxis = { max: number; ticks: number[] };

/** Zero-based linear scale for weekly volume. */
export function volumeAxis(peak: number): LinearAxis {
	if (peak <= 0) {
		return { max: 0, ticks: [0] };
	}
	const step = niceStep(peak);
	const max = roundFloat(Math.ceil(peak / step) * step);
	return { max, ticks: ticksBetween(0, max, step) };
}

export type RangeAxis = { min: number; max: number; ticks: number[] };

/** Padded weight scale for estimated one-rep maxes. */
export function estimateAxis(values: number[]): RangeAxis {
	const low = Math.min(...values);
	const high = Math.max(...values);
	const step = Math.max(5, niceStep(high - low || 10));
	const min = Math.max(0, Math.floor((low - step * 0.2) / step) * step);
	const max = Math.ceil((high + step * 0.2) / step) * step;
	return { min, max, ticks: ticksBetween(min, max, step) };
}

/**
 * Scale for progress from assisted to added weight, where assistance is below
 * zero. Zero always has a tick, and only sides with values get room.
 */
export function assistedProgressAxis(values: number[]): RangeAxis {
	const low = Math.min(0, ...values);
	const high = Math.max(0, ...values);
	const step = Math.max(5, niceStep(high - low || 10));
	const isPlain = low === high;
	/** The end of the scale on one side of zero, a little past its furthest value. */
	const reach = (extent: number) =>
		extent > 0 || isPlain ? Math.ceil((extent + step * 0.2) / step) * step : 0;
	const min = 0 - reach(-low);
	const max = reach(high);
	return { min, max, ticks: ticksBetween(min, max, step) };
}

const compactFormat = new Intl.NumberFormat("en-US", {
	maximumFractionDigits: 1,
});

export function formatCompactNumber(value: number): string {
	if (value >= 1_000_000) {
		return `${compactFormat.format(value / 1_000_000)}M`;
	}
	if (value >= 1_000) {
		return `${compactFormat.format(value / 1_000)}k`;
	}
	return compactFormat.format(value);
}

/** Index of the latest week with the highest volume, or -1 without volume. */
export function peakWeekIndex(weeks: { volume: number }[]): number {
	let peak = -1;
	weeks.forEach((week, index) => {
		if (week.volume > 0 && (peak < 0 || week.volume >= weeks[peak].volume)) {
			peak = index;
		}
	});
	return peak;
}

export type EstimatePoint = {
	sessionId: string;
	sessionName: string;
	date: string;
	/** Best estimated one-rep max, or null when the session has none. */
	estimate: number | null;
	/** True only for the session that holds the all-time Est. 1RM record. */
	isRecord: boolean;
};

/**
 * Chronological estimate series for a newest-first exercise history. The
 * record point is the session the server flags as the Est. 1RM record holder.
 */
export function estimateSeries(
	sessions: ExerciseHistorySessionDto[],
): EstimatePoint[] {
	return [...sessions].reverse().map((session) => {
		const estimate = session.bestE1rm > 0 ? session.bestE1rm : null;
		return {
			sessionId: session.sessionId,
			sessionName: session.sessionName,
			date: session.date,
			estimate,
			isRecord: session.holdsE1rmRecord,
		};
	});
}
