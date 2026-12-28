import { QueryClientProvider } from "@tanstack/react-query";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { ProgressAnalytics } from "@/components/dashboard/ProgressAnalytics";
import { ExerciseHistoryTab } from "@/components/exercises/ExerciseHistoryTab";
import { useDashboardAnalytics } from "@/hooks/queries/use-dashboard";
import { queryKeys } from "@/lib/query-keys";
import type {
	DashboardAnalytics,
	ExerciseHistoryResponse,
	ExerciseHistorySessionDto,
} from "@/lib/types";
import { createTestQueryClient } from "@/test/query-client";
import "@/styles/globals.css";
import { expectContrast } from "./contrast";

const weeks: [string, string, number, number, number][] = [
	["2026-02-16", "Feb 16", 8200, 2, 14],
	["2026-02-23", "Feb 23", 10500, 2, 16],
	["2026-03-02", "Mar 2", 9300, 2, 14],
	["2026-03-09", "Mar 9", 0, 0, 0],
	["2026-03-16", "Mar 16", 11200, 2, 14],
	["2026-03-23", "Mar 23", 15800, 3, 14],
	["2026-03-30", "Mar 30", 13600, 2, 8],
	["2026-04-06", "Apr 6", 7400, 1, 4],
];

const analytics: DashboardAnalytics = {
	weeklyVolume: weeks.map(([weekStart, label, volume, sessions, sets]) => ({
		weekStart,
		label,
		volume,
		sessions,
		sets,
	})),
	muscleGroupDistribution: [
		{ muscleGroupId: "chest", name: "chest", sets: 18, percentage: 45 },
		{ muscleGroupId: "back", name: "upper back", sets: 14, percentage: 35 },
		{ muscleGroupId: "quads", name: "quadriceps", sets: 7, percentage: 18 },
		{ muscleGroupId: "biceps", name: "biceps", sets: 1, percentage: 2 },
	],
	personalRecords: [
		{
			exerciseId: "bench",
			exerciseName: "Bench Press",
			unit: "lb",
			loadType: "external",
			heaviestWeight: {
				value: 190,
				date: "2026-03-27T12:00:00.000Z",
				sessionId: "f",
			},
			estimated1RM: {
				value: 221.7,
				date: "2026-03-27T12:00:00.000Z",
				sessionId: "f",
			},
			setVolume: {
				value: 1330,
				date: "2026-03-27T12:00:00.000Z",
				sessionId: "f",
			},
		},
	],
	sessionPrCounts: {},
	primaryWeightUnit: "lb",
	totalVolume30d: 48000,
};

function session(
	sessionId: string,
	name: string,
	date: string,
	weight: number,
	reps: number,
	bestE1rm: number,
): ExerciseHistorySessionDto {
	return {
		sessionId,
		sessionName: name,
		date: `${date}T12:00:00.000Z`,
		bestWeight: weight,
		bestE1rm,
		totalVolume: weight * reps,
		holdsE1rmRecord: sessionId === "f",
		sets: [
			{
				id: `${sessionId}-1`,
				type: "NORMAL",
				reps,
				weight,
				weightUnit: weight > 0 ? "lbs" : "",
				repetitionUnit: "Reps",
				completed: true,
			},
		],
	};
}

// Newest first. Mar 12 has no estimate; Mar 27 holds the Est. 1RM record.
const history: ExerciseHistoryResponse = {
	exerciseId: "bench",
	personalBests: {
		loadType: "external",
		maxWeight: {
			value: 190,
			unit: "lbs",
			date: "2026-03-27T12:00:00.000Z",
			sessionId: "f",
		},
		bestE1rm: {
			value: 221.7,
			unit: "lbs",
			date: "2026-03-27T12:00:00.000Z",
			sessionId: "f",
		},
		bestSetVolume: {
			value: 1330,
			unit: "lbs",
			date: "2026-03-27T12:00:00.000Z",
			sessionId: "f",
		},
		totalSessions: 7,
	},
	sessions: [
		session("g", "Upper Power", "2026-04-08", 170, 7, 209.7),
		session("f", "Push Day", "2026-03-27", 190, 5, 221.7),
		session("e", "Upper Power", "2026-03-23", 175, 5, 204.2),
		session("d", "Push Day", "2026-03-12", 0, 15, 0),
		session("c", "Upper Power", "2026-03-05", 165, 5, 192.5),
		session("b", "Push Day", "2026-02-23", 170, 5, 198.3),
		session("a", "Upper Power", "2026-02-17", 160, 5, 186.7),
	],
};

/** One charted set of the assisted capture. */
function assistedPoint(
	date: string,
	exerciseId: string,
	weight: number,
	reps: number,
) {
	return {
		sessionId: date,
		date: `${date}T12:00:00.000Z`,
		exerciseId,
		weight,
		reps,
	};
}

// Two assisted versions, plain and weighted sets, across a new year. Mar 2 has
// a set of two exercises.
const assistedHistory: ExerciseHistoryResponse = {
	exerciseId: "pull-up",
	personalBests: {
		loadType: "bodyweight",
		heaviestAddedWeight: {
			value: 25,
			reps: 5,
			unit: "lb",
			date: "2026-04-06T12:00:00.000Z",
			sessionId: "2026-04-06",
		},
		mostReps: {
			reps: 9,
			addedWeight: 0,
			unit: "lb",
			date: "2026-03-23T12:00:00.000Z",
			sessionId: "2026-03-23",
		},
		totalSessions: 4,
	},
	sessions: [
		session("2026-04-06", "Pull Day", "2026-04-06", 25, 5, 0),
		session("2026-03-23", "Pull Day", "2026-03-23", 0, 9, 0),
	],
	assistedProgress: {
		unit: "lb",
		exercises: [
			{
				id: "pull-up",
				name: "Pull-up",
				archived: false,
				loadType: "bodyweight",
			},
			{
				id: "band",
				name: "Band pull-up",
				archived: false,
				loadType: "assisted",
			},
			{
				id: "machine",
				name: "Machine pull-up",
				archived: true,
				loadType: "assisted",
			},
		],
		points: [
			assistedPoint("2025-11-17", "machine", 90, 8),
			assistedPoint("2025-12-01", "machine", 75, 8),
			assistedPoint("2025-12-22", "machine", 60, 8),
			assistedPoint("2026-01-05", "band", 60, 8),
			assistedPoint("2026-01-26", "band", 45, 7),
			assistedPoint("2026-02-16", "band", 30, 8),
			assistedPoint("2026-03-02", "band", 30, 10),
			assistedPoint("2026-03-02", "pull-up", 0, 3),
			assistedPoint("2026-03-23", "pull-up", 0, 9),
			assistedPoint("2026-04-06", "pull-up", 25, 5),
		],
	},
};

const REGIONS = {
	progress: { name: "Weekly volume", disclosure: "Weekly values" },
	history: { name: "Est. 1RM progression", disclosure: "Session estimates" },
	assisted: {
		name: "Assisted to unassisted progress",
		disclosure: "Session values",
	},
} as const;

const matrix = [
	{ surface: "progress", palette: "light", width: 1280, open: false },
	{ surface: "progress", palette: "dark", width: 390, open: true },
	{ surface: "history", palette: "light", width: 390, open: true },
	{ surface: "history", palette: "dark", width: 1280, open: false },
	{ surface: "assisted", palette: "light", width: 390, open: true },
	{ surface: "assisted", palette: "dark", width: 1280, open: false },
] as const;

function color(element: Element, property: "color" | "fill"): string {
	return getComputedStyle(element)[property];
}

function Analytics() {
	return <ProgressAnalytics query={useDashboardAnalytics()} />;
}

/** Holds the analytics, fresh, so that nothing is requested. */
function createLoadedClient() {
	const client = createTestQueryClient({
		defaultOptions: {
			queries: {
				staleTime: Number.POSITIVE_INFINITY,
				gcTime: Number.POSITIVE_INFINITY,
			},
		},
	});
	client.setQueryData(queryKeys.dashboard.analytics(), analytics);
	return client;
}

test.for(matrix)(
	"signal $surface: $palette $width",
	async ({ surface, palette, width, open }) => {
		const root = document.documentElement;
		const originalClass = root.className;
		root.classList.remove("light", "dark");
		root.classList.add(palette);
		// Tall enough that the whole surface fits in the element capture.
		await page.viewport(width, 2000);
		try {
			const screen = await render(
				<main className="bg-background p-4 text-foreground">
					{surface === "progress" ? (
						<QueryClientProvider client={createLoadedClient()}>
							<Analytics />
						</QueryClientProvider>
					) : (
						<div className="mx-auto max-w-[512px]">
							<ExerciseHistoryTab
								history={surface === "assisted" ? assistedHistory : history}
								isLoading={false}
								isError={false}
							/>
						</div>
					)}
				</main>,
			);
			await document.fonts.ready;
			const region = screen.getByRole("region", {
				name: REGIONS[surface].name,
			});
			const chart = region.getByRole("img");
			await expect.element(chart).toBeVisible();
			const svg = chart.element();
			const surfaceColor = getComputedStyle(region.element()).backgroundColor;

			// Essential marks and labels on the opaque plot surface.
			const marks = svg.querySelectorAll(
				'[data-mark="bar"], [data-segment], [data-line]',
			);
			const tick = svg.querySelector("[data-tick]");
			if (marks.length === 0 || !tick) throw new Error("Missing chart marks");
			for (const mark of marks) {
				expectContrast(
					"Series mark",
					surface === "progress"
						? color(mark, "fill")
						: getComputedStyle(mark).stroke,
					surfaceColor,
					3,
				);
			}
			expectContrast("Tick label", color(tick, "fill"), surfaceColor, 4.5);
			if (surface === "progress") {
				const zero = svg.querySelector('[data-mark="zero"]');
				if (!zero) throw new Error("Missing true-zero mark");
				expectContrast(
					"Zero dash",
					getComputedStyle(zero).stroke,
					surfaceColor,
					3,
				);
				const badge = screen
					.getByRole("region", { name: "Personal records" })
					.getByText("PR", { exact: true })
					.element();
				const badgeSurface = badge.parentElement;
				if (!badgeSurface) throw new Error("Missing PR badge surface");
				expectContrast(
					"PR badge text",
					color(badge, "color"),
					getComputedStyle(badgeSurface).backgroundColor,
					4.5,
				);
			} else if (surface === "history") {
				const record = svg.querySelector("[data-record]");
				if (!record) throw new Error("Missing PR mark");
				expectContrast("PR diamond", color(record, "fill"), surfaceColor, 3);
			}

			const summary = region.getByText(REGIONS[surface].disclosure, {
				exact: true,
			});
			expectContrast(
				"Disclosure label",
				color(summary.element(), "color"),
				surfaceColor,
				4.5,
			);
			if (open) {
				(summary.element() as HTMLElement).focus();
				await userEvent.keyboard("{Enter}");
				await expect.element(region.getByRole("table")).toBeVisible();
				(summary.element() as HTMLElement).blur();
			}

			await expect
				.element(screen.getByRole("main"))
				.toMatchScreenshot(`signal-${surface}-${palette}-${width}`);
		} finally {
			root.className = originalClass;
			await page.viewport(1280, 800);
		}
	},
);
