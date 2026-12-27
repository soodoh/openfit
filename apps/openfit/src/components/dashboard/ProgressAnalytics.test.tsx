import { focusManager, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { useDashboardAnalytics } from "@/hooks/queries/use-dashboard";
import type { DashboardAnalytics } from "@/lib/types";
import {
	type FetchAnswer,
	failWith,
	holdAnswer,
	stubFetch,
	succeedWith,
} from "@/test/fetch";
import { createTestQueryClient } from "@/test/query-client";
import { regainWindowFocus } from "@/test/window-focus";
import { ProgressAnalytics } from "./ProgressAnalytics";
import "@/styles/globals.css";

vi.mock("@/components/exercises/ExerciseDetailModal", () => ({
	ExerciseDetailModal: ({
		exercise,
		open,
		onClose,
	}: {
		exercise: { id: string; name: string };
		open: boolean;
		onClose: () => void;
	}) =>
		open ? (
			<div data-testid="exercise-detail-modal">
				<span>
					{exercise.id}:{exercise.name}
				</span>
				<button type="button" onClick={onClose}>
					Close modal
				</button>
			</div>
		) : null,
}));

const sampleAnalytics: DashboardAnalytics = {
	weeklyVolume: [
		{
			weekStart: "2026-02-16",
			label: "Feb 16",
			sessions: 0,
			sets: 0,
			volume: 0,
		},
		{
			weekStart: "2026-02-23",
			label: "Feb 23",
			sessions: 1,
			sets: 1,
			volume: 850,
		},
		{
			weekStart: "2026-03-02",
			label: "Mar 2",
			sessions: 2,
			sets: 16,
			volume: 12500,
		},
		{
			weekStart: "2026-03-09",
			label: "Mar 9",
			sessions: 2,
			sets: 18,
			volume: 14000,
		},
		{
			weekStart: "2026-03-16",
			label: "Mar 16",
			sessions: 3,
			sets: 24,
			volume: 21000,
		},
		{
			weekStart: "2026-03-23",
			label: "Mar 23",
			sessions: 2,
			sets: 20,
			volume: 18500,
		},
		{
			weekStart: "2026-03-30",
			label: "Mar 30",
			sessions: 3,
			sets: 26,
			volume: 1200000,
		},
		{
			weekStart: "2026-04-06",
			label: "Apr 6",
			sessions: 1,
			sets: 10,
			volume: 10000,
		},
	],
	muscleGroupDistribution: [
		{ muscleGroupId: "mg-1", name: "chest", sets: 18, percentage: 45 },
		{ muscleGroupId: "mg-2", name: "upper back", sets: 14, percentage: 35 },
		{ muscleGroupId: "mg-3", name: "quadriceps", sets: 7, percentage: 18 },
		{ muscleGroupId: "mg-4", name: "biceps", sets: 1, percentage: 2 },
	],
	personalRecords: [
		{
			exerciseId: "ex-bench",
			exerciseName: "Bench Press",
			unit: "lb",
			loadType: "external",
			heaviestWeight: {
				value: 160,
				date: "2026-04-08T10:00:00.000Z",
				sessionId: "s-2",
			},
			estimated1RM: {
				value: 170,
				date: "2026-04-01T10:00:00.000Z",
				sessionId: "s-1",
			},
			setVolume: {
				value: 600.46,
				date: "2026-04-01T10:00:00.000Z",
				sessionId: "s-1",
			},
		},
		{
			exerciseId: "ex-squat",
			exerciseName: "Back Squat",
			unit: "",
			loadType: "external",
			heaviestWeight: {
				value: 315,
				date: "2026-04-04T10:00:00.000Z",
				sessionId: "s-3",
			},
			estimated1RM: {
				value: 367.5,
				date: "2026-04-04T10:00:00.000Z",
				sessionId: "s-3",
			},
			setVolume: {
				value: 1575,
				date: "2026-04-04T10:00:00.000Z",
				sessionId: "s-3",
			},
		},
	],
	sessionPrCounts: { "s-2": 1 },
	primaryWeightUnit: "lb",
	totalVolume30d: 1263500.46,
};

const ANALYTICS_PATH = "/api/dashboard/analytics";

function Analytics() {
	return <ProgressAnalytics query={useDashboardAnalytics()} />;
}

/** Renders with the dashboard's own query, whose requests get this answer. */
async function renderAnalytics(answer: FetchAnswer) {
	const api = stubFetch({ [ANALYTICS_PATH]: answer });
	const screen = await render(
		<QueryClientProvider client={createTestQueryClient()}>
			<Analytics />
		</QueryClientProvider>,
	);
	return { api, screen };
}

/** Renders these analytics, once they have loaded. */
async function renderLoaded(analytics: DashboardAnalytics) {
	const { screen } = await renderAnalytics(succeedWith(analytics));
	await expect
		.element(screen.getByLabelText("Loading analytics"))
		.not.toBeInTheDocument();
	return screen;
}

afterEach(() => {
	focusManager.setFocused(undefined);
	vi.unstubAllGlobals();
});

describe("ProgressAnalytics", () => {
	it("renders a loading skeleton while analytics are loading", async () => {
		const { screen } = await renderAnalytics(holdAnswer());

		await expect
			.element(screen.getByLabelText("Loading analytics"))
			.toBeInTheDocument();
		expect(document.querySelectorAll(".animate-pulse").length).toBeGreaterThan(
			0,
		);
	});

	it("renders the empty state when there is no completed workout data", async () => {
		const emptyAnalytics: DashboardAnalytics = {
			weeklyVolume: [
				{
					weekStart: "2026-04-06",
					label: "Apr 6",
					sessions: 0,
					sets: 0,
					volume: 0,
				},
			],
			muscleGroupDistribution: [],
			personalRecords: [],
			sessionPrCounts: {},
			primaryWeightUnit: "lb",
			totalVolume30d: 0,
		};

		const screen = await renderLoaded(emptyAnalytics);

		await expect
			.element(screen.getByText("No progress data yet"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText(/^Complete workouts to see your weekly volume/))
			.toBeVisible();
		await expect.element(screen.getByRole("img")).not.toBeInTheDocument();
	});

	describe("weekly volume", () => {
		it("labels the measure, the separate 30-day total, this week and the peak week", async () => {
			const screen = await renderLoaded(sampleAnalytics);
			const card = screen.getByRole("region", { name: "Weekly volume" });

			await expect
				.element(card.getByText("Weight × reps · lb · last 8 weeks"))
				.toBeInTheDocument();
			await expect
				.element(card.getByText("1,263,500.5 lb", { exact: true }))
				.toBeInTheDocument();
			await expect
				.element(card.getByText("30-day volume", { exact: true }))
				.toBeInTheDocument();
			await expect
				.element(card.getByText("This week", { exact: true }))
				.toBeInTheDocument();
			await expect
				.element(card.getByText("10,000 lb · 1 session"))
				.toBeInTheDocument();
			await expect
				.element(card.getByText("Peak week · Mar 30", { exact: true }))
				.toBeInTheDocument();
			await expect
				.element(card.getByText("1,200,000 lb", { exact: true }))
				.toBeInTheDocument();
			await expect.element(card.getByText(/record|PR/)).not.toBeInTheDocument();
		});

		it("plots eight columns on a labeled zero-based scale with a true-zero mark", async () => {
			const screen = await renderLoaded(sampleAnalytics);
			const chart = screen.getByRole("img", {
				name: "Weekly volume in lb for 8 weeks from Feb 16 to Apr 6. This week 10,000 lb. Peak week Mar 30, 1,200,000 lb.",
			});
			await expect.element(chart).toBeInTheDocument();

			const svg = chart.element();
			const tickLabels = [...svg.querySelectorAll("[data-tick]")].map(
				(tick) => tick.textContent,
			);
			expect(tickLabels).toEqual(["0", "500k", "1M", "1.5M"]);
			expect(svg.querySelectorAll("[data-week]")).toHaveLength(8);
			expect(
				svg
					.querySelector('[data-week="2026-02-16"]')
					?.getAttribute("data-mark"),
			).toBe("zero");
			expect(
				svg
					.querySelector('[data-week="2026-04-06"]')
					?.getAttribute("data-mark"),
			).toBe("current");
			expect(
				svg
					.querySelector('[data-week="2026-03-30"]')
					?.getAttribute("data-mark"),
			).toBe("bar");
		});

		it("reveals exact dated values from a keyboard-operable disclosure", async () => {
			const screen = await renderLoaded(sampleAnalytics);
			const card = screen.getByRole("region", { name: "Weekly volume" });
			const table = card.getByRole("table", { name: "Weekly values" });
			// Collapsed: the table is not exposed until the disclosure opens.
			await expect.element(table).not.toBeInTheDocument();

			const toggle = card.getByText("Weekly values", { exact: true });
			(toggle.element() as HTMLElement).focus();
			await userEvent.keyboard("{Enter}");
			await expect.element(table).toBeVisible();

			const rows = [...table.element().querySelectorAll("tbody tr")].map(
				(row) =>
					[...row.querySelectorAll("th, td")].map((cell) => cell.textContent),
			);
			expect(rows[0]).toEqual(["Feb 16", "0", "0", "0"]);
			expect(rows[6]).toEqual(["Mar 30 · Peak week", "1,200,000", "3", "26"]);
			expect(rows[7]).toEqual(["Apr 6 · This week", "10,000", "1", "10"]);
			await expect
				.element(table.getByRole("columnheader", { name: "Volume (lb)" }))
				.toBeInTheDocument();
		});

		it("keeps a zero current week labeled rather than hidden", async () => {
			const weeklyVolume = sampleAnalytics.weeklyVolume.map((bucket, index) =>
				index === 7 ? { ...bucket, sessions: 0, sets: 0, volume: 0 } : bucket,
			);
			const screen = await renderLoaded({ ...sampleAnalytics, weeklyVolume });
			const card = screen.getByRole("region", { name: "Weekly volume" });
			await expect
				.element(card.getByText("0 lb · 0 sessions"))
				.toBeInTheDocument();
			const chart = card.getByRole("img");
			await expect.element(chart).toBeVisible();
			const svg = chart.element();
			expect(
				svg
					.querySelector('[data-week="2026-04-06"]')
					?.getAttribute("data-mark"),
			).toBe("zero");
		});

		it("shows workouts without weighted volume instead of an empty grid", async () => {
			const weeklyVolume = sampleAnalytics.weeklyVolume.map((bucket) => ({
				...bucket,
				volume: 0,
			}));
			const screen = await renderLoaded({
				...sampleAnalytics,
				weeklyVolume,
				totalVolume30d: 0,
			});
			const card = screen.getByRole("region", { name: "Weekly volume" });
			await expect
				.element(card.getByText("No weighted volume in this period"))
				.toBeInTheDocument();
			await expect
				.element(card.getByText("14 completed sessions added no volume."))
				.toBeVisible();
			await expect.element(card.getByRole("img")).not.toBeInTheDocument();
		});

		it("does not imply prior workouts when the period has none", async () => {
			const weeklyVolume = sampleAnalytics.weeklyVolume.map((bucket) => ({
				...bucket,
				sessions: 0,
				sets: 0,
				volume: 0,
			}));
			const screen = await renderLoaded({
				...sampleAnalytics,
				weeklyVolume,
				totalVolume30d: 0,
			});
			const card = screen.getByRole("region", { name: "Weekly volume" });
			await expect
				.element(
					card.getByText(
						"Finish a workout with weighted sets to see weekly volume here.",
					),
				)
				.toBeVisible();
		});

		it("omits the unit when none is reported", async () => {
			const screen = await renderLoaded({
				...sampleAnalytics,
				primaryWeightUnit: "",
			});
			const card = screen.getByRole("region", { name: "Weekly volume" });
			await expect
				.element(card.getByText("Weight × reps · last 8 weeks"))
				.toBeVisible();
			await expect
				.element(card.getByText("1,263,500.5", { exact: true }))
				.toBeVisible();
			await expect
				.element(
					card.getByRole("img", {
						name: "Weekly volume for 8 weeks from Feb 16 to Apr 6. This week 10,000. Peak week Mar 30, 1,200,000.",
					}),
				)
				.toBeVisible();
			await userEvent.click(card.getByText("Weekly values", { exact: true }));
			await expect
				.element(card.getByRole("columnheader", { name: "Volume" }))
				.toBeVisible();
		});

		it("keeps the plot inside a 320px card with 12px labels and a 44px disclosure", async () => {
			await page.viewport(320, 800);
			try {
				const screen = await renderLoaded(sampleAnalytics);
				const card = screen.getByRole("region", { name: "Weekly volume" });
				const chart = card.getByRole("img");
				await expect.element(chart).toBeVisible();
				const svg = chart.element();
				const cardBox = card.element().getBoundingClientRect();
				await expect
					.poll(() => svg.getBoundingClientRect().right)
					.toBeLessThanOrEqual(cardBox.right);
				expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
				for (const text of svg.querySelectorAll("text")) {
					expect(getComputedStyle(text).fontSize).toBe("12px");
				}
				const labels = [...svg.querySelectorAll("[data-week-label]")].map(
					(label) => label.textContent,
				);
				expect(labels.at(-1)).toBe("Apr 6");
				expect(labels.length).toBeLessThan(8);
				const toggle = card.getByText("Weekly values", { exact: true });
				expect(
					toggle.element().getBoundingClientRect().height,
				).toBeGreaterThanOrEqual(44);
			} finally {
				await page.viewport(1280, 800);
			}
		});
	});

	describe("muscle group balance", () => {
		function shareRows(region: HTMLElement) {
			return [...region.querySelectorAll("li")].map((row) => {
				const track = row.querySelector("[data-share-track]");
				const fill = track?.firstElementChild;
				if (!track || !fill) throw new Error("Missing share track");
				return {
					text: row.querySelector("p")?.textContent,
					ratio:
						fill.getBoundingClientRect().width /
						track.getBoundingClientRect().width,
				};
			});
		}

		it("keeps the supplied order with exact counts and shares on a shared 0–100% scale", async () => {
			const screen = await renderLoaded(sampleAnalytics);
			const region = screen.getByRole("region", {
				name: "Muscle group balance",
			});
			await expect
				.element(
					region.getByText(
						"Completed sets by primary muscle group · last 30 days",
					),
				)
				.toBeInTheDocument();
			await expect
				.element(region.getByText("0%", { exact: true }))
				.toBeVisible();
			await expect
				.element(region.getByText("100%", { exact: true }))
				.toBeVisible();

			const rows = shareRows(region.element() as HTMLElement);
			expect(rows.map((row) => row.text)).toEqual([
				"Chest18 sets · 45%",
				"Upper Back14 sets · 35%",
				"Quadriceps7 sets · 18%",
				"Biceps1 set · 2%",
			]);
			expect(rows.map((row) => Number(row.ratio.toFixed(2)))).toEqual([
				0.45, 0.35, 0.18, 0.02,
			]);
		});

		it("lets a single group fill its whole track", async () => {
			const screen = await renderLoaded({
				...sampleAnalytics,
				muscleGroupDistribution: [
					{
						muscleGroupId: "mg-1",
						name: "chest",
						sets: 3,
						percentage: 100,
					},
				],
			});
			const region = screen.getByRole("region", {
				name: "Muscle group balance",
			});
			await expect.element(region.getByText("3 sets · 100%")).toBeVisible();
			expect(shareRows(region.element() as HTMLElement)[0].ratio).toBe(1);
		});
	});

	it("shows each record metric with its own holder date and opens ExerciseDetailModal from a personal record row", async () => {
		const screen = await renderLoaded(sampleAnalytics);

		await expect
			.element(screen.getByRole("heading", { name: "Progress & Analytics" }))
			.toBeInTheDocument();
		const records = screen.getByRole("region", { name: "Personal records" });
		const bench = records.getByRole("button", { name: /Bench Press/ });
		await expect.element(bench.getByText("PR", { exact: true })).toBeVisible();

		const metricRows = [
			...bench.element().querySelectorAll("[data-record-metric]"),
		].map((row) => ({
			metric: row.getAttribute("data-record-metric"),
			sessionId: row.getAttribute("data-session-id"),
			label: row.querySelector("dt")?.textContent,
			value: row.querySelector("dd")?.textContent,
		}));
		expect(metricRows).toEqual([
			{
				metric: "heaviestWeight",
				sessionId: "s-2",
				label: "Heaviest weight",
				value: "160 lb · Apr 8, 2026",
			},
			{
				metric: "estimated1RM",
				sessionId: "s-1",
				label: "Est. 1RM",
				value: "170 lb · Apr 1, 2026",
			},
			{
				metric: "setVolume",
				sessionId: "s-1",
				label: "Set volume",
				value: "600.5 lb · Apr 1, 2026",
			},
		]);

		const squat = records.getByRole("button", { name: /Back Squat/ });
		await expect.element(squat.getByText("315", { exact: true })).toBeVisible();

		await userEvent.click(screen.getByRole("button", { name: /Bench Press/i }));

		await expect
			.element(screen.getByText("ex-bench:Bench Press"))
			.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Close modal" }));
		await expect
			.element(screen.getByTestId("exercise-detail-modal"))
			.not.toBeInTheDocument();
	});

	it("shows a load failure with retry instead of empty progress", async () => {
		const { api, screen } = await renderAnalytics(failWith());
		await expect
			.element(screen.getByText("Couldn't load progress"))
			.toBeVisible();
		await expect
			.element(screen.getByText("No progress data yet"))
			.not.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: "Try again" }));
		await vi.waitFor(() => expect(api.calls(ANALYTICS_PATH)).toHaveLength(2));
	});

	it("renders section-level empty states when muscle groups or PRs are missing individually", async () => {
		const partialAnalytics: DashboardAnalytics = {
			weeklyVolume: [
				{
					weekStart: "2026-04-06",
					label: "Apr 6",
					sessions: 1,
					sets: 3,
					volume: 500,
				},
			],
			muscleGroupDistribution: [],
			personalRecords: [],
			sessionPrCounts: {},
			primaryWeightUnit: "kg",
			totalVolume30d: 500,
		};

		const screen = await renderLoaded(partialAnalytics);

		await expect
			.element(screen.getByText("Weight × reps · kg · last 1 week"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("No completed sets in this period"))
			.toBeInTheDocument();
		await expect
			.element(
				screen.getByText("Complete sets to start tracking personal records."),
			)
			.toBeInTheDocument();
	});

	it("lists only least assistance for an assisted exercise", async () => {
		const screen = await renderLoaded({
			...sampleAnalytics,
			personalRecords: [
				{
					exerciseId: "ex-pull-up",
					exerciseName: "Assisted Pull-Up",
					unit: "lb",
					loadType: "assisted",
					leastAssistance: {
						value: 40,
						reps: 8,
						date: "2026-04-08T10:00:00.000Z",
						sessionId: "s-2",
					},
				},
			],
		});
		const item = screen
			.getByRole("region", { name: "Personal records" })
			.getByRole("button", { name: /Assisted Pull-Up/ });

		await expect.element(item).toBeVisible();
		expect(
			[...item.element().querySelectorAll("dl > div")].map((metric) => [
				metric.getAttribute("data-record-metric"),
				metric.getAttribute("data-session-id"),
				metric.textContent,
			]),
		).toEqual([
			["leastAssistance", "s-2", "Least assistance40 lb × 8 · Apr 8, 2026"],
		]);
	});
});

describe("ProgressAnalytics records of bodyweight exercises", () => {
	it("lists whichever of heaviest added weight and most reps each one has", async () => {
		const bodyweight = { unit: "lb", loadType: "bodyweight" } as const;
		const plain = {
			reps: 12,
			addedWeight: 0,
			date: "2026-04-01T10:00:00.000Z",
			sessionId: "s-1",
		};
		const screen = await renderLoaded({
			...sampleAnalytics,
			personalRecords: [
				{
					...bodyweight,
					exerciseId: "ex-pull-up",
					exerciseName: "Pull-Up",
					heaviestAddedWeight: {
						value: 25,
						reps: 8,
						date: "2026-04-08T10:00:00.000Z",
						sessionId: "s-2",
					},
					mostReps: { ...plain, addedWeight: 10 },
				},
				{
					...bodyweight,
					exerciseId: "ex-dip",
					exerciseName: "Dip",
					heaviestAddedWeight: null,
					mostReps: plain,
				},
			],
		});
		const records = screen.getByRole("region", { name: "Personal records" });
		const metrics = (name: string) =>
			[
				...records
					.getByRole("button", { name: new RegExp(name) })
					.element()
					.querySelectorAll("dl > div"),
			].map((metric) => [
				metric.getAttribute("data-record-metric"),
				metric.getAttribute("data-session-id"),
				metric.textContent,
			]);

		await expect.element(records).toBeVisible();
		expect(metrics("Pull-Up")).toEqual([
			[
				"heaviestAddedWeight",
				"s-2",
				"Heaviest added weight25 lb × 8 · Apr 8, 2026",
			],
			["mostReps", "s-1", "Most reps12 reps (+10 lb) · Apr 1, 2026"],
		]);
		expect(metrics("Dip")).toEqual([
			["mostReps", "s-1", "Most reps12 reps · Apr 1, 2026"],
		]);
	});
});

describe("ProgressAnalytics after analytics failed to load", () => {
	it("keeps the focused retry while refetched on window focus, then moves focus to the heading", async () => {
		const { api, screen } = await renderAnalytics(failWith());
		const error = screen.getByText("Couldn't load progress");
		const retry = screen.getByRole("button", { name: "Try again" });
		await expect.element(error).toBeVisible();
		(retry.element() as HTMLElement).focus();

		const pending = holdAnswer();
		api.answer(ANALYTICS_PATH, pending);
		regainWindowFocus();

		await expect.element(retry).toHaveAttribute("aria-disabled", "true");
		await expect.element(error).toBeVisible();
		await expect.element(retry).toHaveFocus();
		await expect
			.element(screen.getByLabelText("Loading analytics"))
			.not.toBeInTheDocument();
		pending.release(failWith());
		await expect.element(retry).toHaveAttribute("aria-disabled", "false");
		await expect.element(retry).toHaveFocus();

		api.answer(ANALYTICS_PATH, succeedWith(sampleAnalytics));
		regainWindowFocus();

		await expect
			.element(screen.getByRole("region", { name: "Weekly volume" }))
			.toBeVisible();
		await expect.element(retry).not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("heading", { name: "Progress & Analytics" }))
			.toHaveFocus();
	});
});
