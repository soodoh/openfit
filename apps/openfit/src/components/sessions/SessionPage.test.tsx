import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { Units } from "@/lib/types";
import { createWorkoutSession } from "@/test/fixtures";
import { SessionPage } from "./SessionPage";

vi.mock("@tanstack/react-router", () => ({
	Link: ({
		children,
		to,
		...props
	}: {
		children: ReactNode;
		to: string;
		[key: string]: unknown;
	}) => (
		<a href={to} {...props}>
			{children}
		</a>
	),
}));

vi.mock("@/components/workoutSet/WorkoutList", () => ({
	WorkoutList: ({
		sessionOrDayId,
		setGroups,
	}: {
		sessionOrDayId: string;
		setGroups: Array<unknown>;
	}) => (
		<div data-testid="workout-list">
			{sessionOrDayId}:{setGroups.length}
		</div>
	),
}));

vi.mock("./EditSessionMenu", () => ({
	EditSessionMenu: () => <div data-testid="edit-session-menu" />,
}));

const units: Units = {
	repetitionUnits: [],
	weightUnits: [],
};

const session = createWorkoutSession({
	name: "Upper Body",
	startTime: new Date("2026-04-08T09:00:00.000Z"),
	endTime: new Date("2026-04-08T11:30:00.000Z"),
	setGroups: [{ sets: [{ completed: true }] }],
});

describe("SessionPage", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("renders the session summary, duration, and workout list", async () => {
		const screen = await render(
			<SessionPage session={session} units={units} />,
		);

		await expect
			.element(screen.getByRole("link", { name: "Back to Logs" }))
			.toHaveAttribute("href", "/logs");
		await expect
			.element(screen.getByRole("heading", { name: "Upper Body" }))
			.toBeInTheDocument();
		await expect.element(screen.getByText("April 8, 2026")).toBeInTheDocument();
		await expect.element(screen.getByText("2h 30m")).toBeInTheDocument();
		await expect
			.element(
				page.elementLocator(
					screen.getByText("Total Sets").element().parentElement as Element,
				),
			)
			.toHaveTextContent("Total Sets1");
		await expect.element(screen.getByText("—").first()).toBeInTheDocument();
		await expect
			.element(screen.getByTestId("edit-session-menu"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("workout-list"))
			.toHaveTextContent("session-1:1");
	});

	it("renders notes and rating details when they are present", async () => {
		const screen = await render(
			<SessionPage
				session={{
					...session,
					name: "Lower Body",
					notes: "Felt strong",
					impression: 5,
				}}
				units={units}
			/>,
		);

		await expect.element(screen.getByText("Felt strong")).toBeInTheDocument();
		await expect.element(screen.getByText("Rating")).toBeInTheDocument();
	});

	it("shows a dash when the session has no end time", async () => {
		const screen = await render(
			<SessionPage
				session={{
					...session,
					endTime: null,
				}}
				units={units}
			/>,
		);

		await expect
			.element(
				page.elementLocator(
					screen.getByText("Duration").element().parentElement as Element,
				),
			)
			.toHaveTextContent("Duration—");
		await expect
			.element(
				page.elementLocator(
					screen.getByText("Notes").element().parentElement as Element,
				),
			)
			.toHaveTextContent("Notes—");
	});

	it("formats shorter sessions in minutes", async () => {
		const screen = await render(
			<SessionPage
				session={{
					...session,
					endTime: "2026-04-08T09:15:00.000Z",
				}}
				units={units}
			/>,
		);

		await expect.element(screen.getByText("15 min")).toBeInTheDocument();
	});

	it("counts total hours past a day", async () => {
		const screen = await render(
			<SessionPage
				session={{
					...session,
					endTime: "2026-04-09T11:05:00.000Z",
				}}
				units={units}
			/>,
		);

		await expect.element(screen.getByText("26h 5m")).toBeInTheDocument();
	});
});
