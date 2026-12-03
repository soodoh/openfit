import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { DashboardAnalytics } from "@/lib/types";
import { ProgressAnalytics } from "./progress-analytics";

vi.mock("@/components/exercises/exercise-detail-modal", () => ({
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
			maxWeight: 225,
			bestE1rm: 262.5,
			unit: "lbs",
			date: "2026-04-07T10:00:00.000Z",
			sessionId: "s-1",
		},
		{
			exerciseId: "ex-squat",
			exerciseName: "Back Squat",
			maxWeight: 315,
			bestE1rm: 367.5,
			unit: "",
			date: "2026-04-04T10:00:00.000Z",
			sessionId: "s-2",
		},
	],
	sessionPrCounts: { "s-1": 1, "s-2": 2 },
	primaryWeightUnit: "lbs",
	totalVolume30d: 1263500,
};

describe("ProgressAnalytics", () => {
	it("renders a loading skeleton while analytics are loading", async () => {
		const screen = await render(
			<ProgressAnalytics analytics={undefined} isLoading />,
		);

		await expect
			.element(screen.getByLabelText("Loading analytics"))
			.toBeInTheDocument();
		expect(document.querySelectorAll(".animate-pulse").length).toBeGreaterThan(
			0,
		);
	});

	it("renders the empty state when there is no completed weighted workout data", async () => {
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
			primaryWeightUnit: "lbs",
			totalVolume30d: 0,
		};

		const screen = await render(
			<ProgressAnalytics analytics={emptyAnalytics} isLoading={false} />,
		);

		await expect
			.element(screen.getByText("No progress data yet"))
			.toBeInTheDocument();
		await expect.element(screen.getByRole("img")).not.toBeInTheDocument();
	});

	it("renders the weekly volume chart, muscle group balance, and opens ExerciseDetailModal on PR click", async () => {
		const screen = await render(
			<ProgressAnalytics analytics={sampleAnalytics} isLoading={false} />,
		);

		await expect
			.element(screen.getByRole("heading", { name: "Progress & Analytics" }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole("heading", { name: "Weekly Volume" }))
			.toBeInTheDocument();
		await expect
			.element(
				screen.getByRole("heading", { name: "Muscle Group Balance (30d)" }),
			)
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole("heading", { name: "Personal Records" }))
			.toBeInTheDocument();

		// Accessible SVG bar chart
		const chart = screen.getByRole("img", {
			name: /Weekly training volume across 8 weeks/i,
		});
		await expect.element(chart).toBeInTheDocument();
		await expect.element(screen.getByText("Feb 16")).toBeInTheDocument();
		await expect.element(screen.getByText("Apr 6")).toBeInTheDocument();
		await expect.element(screen.getByText("1.2M")).toBeInTheDocument();
		await expect.element(screen.getByText("12.5k")).toBeInTheDocument();
		await expect.element(screen.getByText("850")).toBeInTheDocument();
		await expect
			.element(screen.getByText("This week: 1 session"))
			.toBeInTheDocument();

		// Muscle group balance rows
		await expect.element(screen.getByText("Chest")).toBeInTheDocument();
		await expect.element(screen.getByText("18 sets (45%)")).toBeInTheDocument();
		await expect.element(screen.getByText("Upper Back")).toBeInTheDocument();
		await expect.element(screen.getByText("1 set (2%)")).toBeInTheDocument();

		// Personal records list + modal interaction
		await expect.element(screen.getByText("Bench Press")).toBeInTheDocument();
		await expect.element(screen.getByText("225 lbs")).toBeInTheDocument();
		await expect
			.element(screen.getByText("Est. 1RM 262.5 lbs"))
			.toBeInTheDocument();
		await expect.element(screen.getByText("Back Squat")).toBeInTheDocument();
		await expect.element(screen.getByText("315")).toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: /Bench Press/i }));

		await expect
			.element(screen.getByText("ex-bench:Bench Press"))
			.toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: "Close modal" }));
		await expect
			.element(screen.getByTestId("exercise-detail-modal"))
			.not.toBeInTheDocument();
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

		const screen = await render(
			<ProgressAnalytics analytics={partialAnalytics} />,
		);

		await expect
			.element(screen.getByText("Last 1 week · 1 session total"))
			.toBeInTheDocument();
		await expect
			.element(
				screen.getByText("No completed sets logged in the last 30 days."),
			)
			.toBeInTheDocument();
		await expect
			.element(
				screen.getByText(
					"Log weighted sets to start tracking personal records.",
				),
			)
			.toBeInTheDocument();
	});
});
