import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { Units } from "@/lib/types";
import { ListView } from "@/lib/types";
import {
	createWorkoutSetGroup,
	type WorkoutSetOverrides,
} from "@/test/fixtures";
import { WorkoutList } from "./WorkoutList";

const mockUseLastPerformance = vi.fn();
vi.mock("@/hooks", () => ({
	useLastPerformance: (...args: unknown[]) => mockUseLastPerformance(...args),
	useReorderSetGroups: () => ({ mutateAsync: vi.fn() }),
}));

vi.mock("@/components/routines/AddExerciseRow", () => ({
	AddExerciseRow: ({ isSession }: { isSession: boolean }) => (
		<div data-testid="add-exercise-row">{String(isSession)}</div>
	),
}));

vi.mock("./WorkoutSetGroup", () => ({
	WorkoutSetGroup: ({
		setGroup,
		isReorderActive,
		startRestTimer,
		lastPerformanceByExercise,
		owner,
		position,
	}: {
		setGroup: { id: string };
		isReorderActive: boolean;
		startRestTimer: (seconds: number) => void;
		lastPerformanceByExercise?: Record<string, unknown>;
		owner: { type: string; id: string };
		position: number;
	}) => (
		<div>
			<div>{`${setGroup.id} is ${owner.type} ${owner.id} group ${position}`}</div>
			<div>{`group-${setGroup.id}-${String(isReorderActive)}`}</div>
			{lastPerformanceByExercise && (
				<div data-testid={`last-perf-map-${setGroup.id}`}>
					{Object.keys(lastPerformanceByExercise).sort().join(",")}
				</div>
			)}
			<button type="button" onClick={() => startRestTimer(75)}>
				Start rest
			</button>
		</div>
	),
}));

const mockUnits: Units = {
	repetitionUnits: [],
	weightUnits: [],
};

const buildSetGroup = (id: string, ...sets: WorkoutSetOverrides[]) =>
	createWorkoutSetGroup({ id, sets: sets.length > 0 ? sets : [{}] });

describe("WorkoutList", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockUseLastPerformance.mockReturnValue({ data: undefined });
	});

	it.each([
		{ view: ListView.EditTemplate, owner: "routineDay" },
		{ view: ListView.ViewSession, owner: "session" },
	])(
		"gives each group its $owner and its position in it",
		async ({ view, owner }) => {
			const screen = await render(
				<WorkoutList
					view={view}
					setGroups={[buildSetGroup("group-1"), buildSetGroup("group-2")]}
					units={mockUnits}
					sessionOrDayId="workout-1"
				/>,
			);

			await expect
				.element(screen.getByText(`group-2 is ${owner} workout-1 group 1`))
				.toBeInTheDocument();
		},
	);

	it("shows the empty state when there are no set groups", async () => {
		const screen = await render(
			<WorkoutList
				view={ListView.EditTemplate}
				setGroups={[]}
				units={mockUnits}
				sessionOrDayId="day-1"
			/>,
		);

		await expect
			.element(screen.getByText("No exercises yet"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByTestId("add-exercise-row"))
			.toHaveTextContent("false");
		await expect
			.element(screen.getByTestId("rest-timer"))
			.not.toBeInTheDocument();
	});

	it("toggles reorder mode for every group", async () => {
		const screen = await render(
			<WorkoutList
				view={ListView.CurrentSession}
				startRestTimer={vi.fn()}
				setGroups={[buildSetGroup("group-1"), buildSetGroup("group-2")]}
				units={mockUnits}
				sessionOrDayId="day-1"
			/>,
		);

		await expect
			.element(screen.getByTestId("add-exercise-row"))
			.toHaveTextContent("true");
		await expect
			.element(screen.getByText("group-group-1-false"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("group-group-2-false"))
			.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("switch", { name: "Reorder exercises" }),
		);

		await expect
			.element(screen.getByText("group-group-1-true"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText("group-group-2-true"))
			.toBeInTheDocument();
	});

	it("fetches last performance once for each exercise in CurrentSession", async () => {
		const secondGroup = buildSetGroup("group-2", {
			exercise: { id: "exercise-2", name: "Fly" },
		});

		await render(
			<WorkoutList
				view={ListView.CurrentSession}
				startRestTimer={vi.fn()}
				setGroups={[
					buildSetGroup("group-1"),
					secondGroup,
					buildSetGroup("group-3"),
				]}
				units={mockUnits}
				sessionOrDayId="session-current"
			/>,
		);

		expect(mockUseLastPerformance).toHaveBeenCalledWith(
			["exercise-1", "exercise-2"],
			"session-current",
			{ enabled: true },
		);
	});

	it("passes lastPerformanceByExercise with all superset exercises in CurrentSession", async () => {
		mockUseLastPerformance.mockReturnValue({
			data: {
				"exercise-1": {
					sessionId: "prev-1",
					sessionName: "Upper",
					date: "2026-04-12T10:00:00.000Z",
					sets: [],
				},
				"exercise-2": {
					sessionId: "prev-2",
					sessionName: "Upper",
					date: "2026-04-11T10:00:00.000Z",
					sets: [],
				},
			},
		});

		const supersetGroup = createWorkoutSetGroup({
			id: "group-super",
			type: "SUPERSET",
			sets: [{}, { exercise: { id: "exercise-2", name: "Dumbbell Row" } }],
		});

		const screen = await render(
			<WorkoutList
				view={ListView.CurrentSession}
				startRestTimer={vi.fn()}
				setGroups={[supersetGroup]}
				units={mockUnits}
				sessionOrDayId="session-superset"
			/>,
		);

		expect(mockUseLastPerformance).toHaveBeenCalledWith(
			["exercise-1", "exercise-2"],
			"session-superset",
			{ enabled: true },
		);
		await expect
			.element(screen.getByTestId("last-perf-map-group-super"))
			.toHaveTextContent("exercise-1,exercise-2");
	});

	it("mounts the barbell plate calculator and defaults its unit from sets or units", async () => {
		const kgGroup = buildSetGroup("group-kg", {
			weightUnit: { id: "kg", name: "kg" },
		});

		const screen = await render(
			<WorkoutList
				view={ListView.CurrentSession}
				startRestTimer={vi.fn()}
				setGroups={[kgGroup]}
				units={{
					repetitionUnits: [],
					weightUnits: [{ id: "lb", name: "lbs" }],
				}}
				sessionOrDayId="session-plates"
			/>,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Plate calculator" }),
		);
		await expect
			.element(screen.getByRole("button", { name: "20 kg" }))
			.toHaveAttribute("aria-pressed", "true");
	});
});
