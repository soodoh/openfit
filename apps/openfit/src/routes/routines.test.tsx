import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { getToastsSnapshot, toast } from "@/lib/toast";
import type { RoutineWithDays } from "@/lib/types";
import { getRouteComponent } from "@/test/route";
import RoutinesRoute from "./routines";

const RoutinesPage = getRouteComponent(RoutinesRoute);

const hooks = vi.hoisted(() => ({
	fetchNextPage: vi.fn(),
	useCurrentSession: vi.fn(),
	useInView: vi.fn(),
	useRoutines: vi.fn(),
	createSession: vi.fn(),
	navigate: vi.fn(),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	useNavigate: () => hooks.navigate,
}));

vi.mock("@/components/routines/CreateRoutine", () => ({
	CreateRoutine: () => <button type="button">New routine</button>,
}));

vi.mock("@/components/routines/RoutineBuilder", () => ({
	RoutineBuilder: ({
		open,
		routine,
		onDeleted,
	}: {
		open: boolean;
		routine: { name: string };
		onDeleted: () => void;
	}) =>
		open ? (
			<div role="dialog" aria-label={`Build ${routine.name}`}>
				<button type="button" onClick={onDeleted}>
					Finish deleting
				</button>
			</div>
		) : null,
}));

vi.mock("@/hooks", () => ({
	useCurrentSession: () => hooks.useCurrentSession(),
	useInView: () => hooks.useInView(),
	useRoutines: (...args: unknown[]) => hooks.useRoutines(...args),
	useCreateSession: () => ({ mutateAsync: hooks.createSession }),
}));

const day = (
	id: string,
	description: string,
	weekdays: number[],
): RoutineWithDays["routineDays"][number] =>
	({ id, description, weekdays, routineId: "strength" }) as never;

const strength = {
	id: "strength",
	name: "Strength foundations",
	description: "A four-day rotation for simple, repeatable strength work.",
	updatedAt: new Date("2026-04-08T12:00:00Z"),
	routineDays: [
		day("upper", "Upper body · Push + pull", [1, 4]),
		day("lower", "Lower body · Squat focus", []),
	],
} as unknown as RoutineWithDays;

const draft = {
	id: "draft",
	name: "Next block draft",
	description: null,
	updatedAt: new Date("2026-04-08T12:00:00Z"),
	routineDays: [],
} as unknown as RoutineWithDays;

function listRoutines(page: RoutineWithDays[]) {
	hooks.useRoutines.mockReturnValue({
		data: { pages: [{ page }] },
		isLoading: false,
		fetchNextPage: hooks.fetchNextPage,
		hasNextPage: false,
		isFetchingNextPage: false,
	});
}

describe("routines route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		toast.clear();
		hooks.useCurrentSession.mockReturnValue({ data: undefined });
		hooks.useInView.mockReturnValue({ ref: vi.fn(), inView: false });
		hooks.createSession.mockResolvedValue({ id: "session-1" });
		listRoutines([]);
	});

	it("shows a skeleton while routines are loading", async () => {
		hooks.useRoutines.mockReturnValue({
			data: undefined,
			isLoading: true,
			fetchNextPage: hooks.fetchNextPage,
			hasNextPage: false,
			isFetchingNextPage: false,
		});

		await render(<RoutinesPage />);

		expect(document.querySelector(".animate-pulse")).toBeInTheDocument();
	});

	it("renders the empty state when there are no routines", async () => {
		const screen = await render(<RoutinesPage />);

		await expect
			.element(screen.getByText("No routines yet"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText(/Create your first workout routine/i))
			.toBeInTheDocument();
	});

	it("lists each named day with its schedule and a labeled Start", async () => {
		listRoutines([strength, draft]);
		const screen = await render(<RoutinesPage />);

		const panel = screen.getByRole("article", {
			name: "Strength foundations",
		});
		await expect
			.element(panel.getByText(strength.description ?? ""))
			.toBeVisible();
		await expect.element(panel.getByText("2 days")).toBeVisible();
		await expect
			.element(panel.getByText("Upper body · Push + pull", { exact: false }))
			.toBeVisible();
		await expect.element(panel.getByText("Mon · Thu")).toBeVisible();
		await expect.element(panel.getByText("Unscheduled")).toBeVisible();
		await expect
			.element(
				panel.getByRole("button", { name: "Start Lower body · Squat focus" }),
			)
			.toBeEnabled();
		await expect
			.element(
				panel.getByRole("button", {
					name: "Build routine: Strength foundations",
				}),
			)
			.toBeVisible();

		const empty = screen.getByRole("article", { name: "Next block draft" });
		await expect.element(empty.getByText("0 days")).toBeVisible();
		await expect.element(empty.getByText("No workout days yet")).toBeVisible();
		await expect
			.element(
				empty.getByRole("button", { name: "Set up routine: Next block draft" }),
			)
			.toBeVisible();
		await expect
			.element(screen.getByText("2 routines total"))
			.toBeInTheDocument();
	});

	it("starts exactly the chosen day and opens the workout", async () => {
		listRoutines([strength]);
		const screen = await render(<RoutinesPage />);

		await userEvent.click(
			screen.getByRole("button", { name: "Start Lower body · Squat focus" }),
		);

		await vi.waitFor(() => {
			expect(hooks.createSession).toHaveBeenCalledWith({
				templateId: "lower",
			});
			expect(hooks.navigate).toHaveBeenCalledWith({
				to: "/workout",
				state: { workoutOrigin: "/routines" },
			});
		});
		expect(hooks.createSession).toHaveBeenCalledTimes(1);
	});

	it("reports a failed start and lets the lifter try again", async () => {
		hooks.createSession.mockRejectedValueOnce(new Error("Server unavailable"));
		listRoutines([strength]);
		const screen = await render(<RoutinesPage />);
		const start = screen.getByRole("button", {
			name: "Start Lower body · Squat focus",
		});

		await userEvent.click(start);

		await vi.waitFor(() =>
			expect(getToastsSnapshot()).toEqual([
				expect.objectContaining({
					title: "Couldn't start the workout",
					description: "Server unavailable",
				}),
			]),
		);
		expect(hooks.navigate).not.toHaveBeenCalled();
		await expect.element(start).toBeEnabled();
	});

	it("explains why Start is disabled during a workout and leaves Resume to the shell", async () => {
		hooks.useCurrentSession.mockReturnValue({
			data: { id: "active", name: "Push day", setGroups: [] },
		});
		listRoutines([strength]);
		const screen = await render(<RoutinesPage />);

		const start = screen.getByRole("button", {
			name: "Start Upper body · Push + pull",
		});
		await expect.element(start).toBeDisabled();
		await expect
			.element(start)
			.toHaveAccessibleDescription(
				"A workout is in progress. Finish it or resume it before starting another day.",
			);
		await expect
			.element(screen.getByRole("link", { name: /resume/i }))
			.not.toBeInTheDocument();
		await userEvent.click(start, { force: true });
		expect(hooks.createSession).not.toHaveBeenCalled();
	});

	it("opens the builder separately from Start", async () => {
		listRoutines([strength]);
		const screen = await render(<RoutinesPage />);

		await userEvent.click(
			screen.getByRole("button", {
				name: "Build routine: Strength foundations",
			}),
		);

		await expect
			.element(
				screen.getByRole("dialog", { name: "Build Strength foundations" }),
			)
			.toBeInTheDocument();
		expect(hooks.createSession).not.toHaveBeenCalled();
	});

	it("returns focus to the page heading once a deleted routine's builder closes", async () => {
		listRoutines([strength]);
		const screen = await render(<RoutinesPage />);
		await userEvent.click(
			screen.getByRole("button", {
				name: "Build routine: Strength foundations",
			}),
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Finish deleting" }),
		);

		await expect
			.element(screen.getByRole("heading", { name: "Routines", level: 1 }))
			.toHaveFocus();
	});

	it("fetches the next page when the sentinel enters view", async () => {
		hooks.useInView.mockReturnValue({ ref: vi.fn(), inView: true });
		hooks.useRoutines.mockReturnValue({
			data: { pages: [{ page: [strength] }] },
			isLoading: false,
			fetchNextPage: hooks.fetchNextPage,
			hasNextPage: true,
			isFetchingNextPage: false,
		});

		const screen = await render(<RoutinesPage />);

		await expect
			.element(screen.getByRole("button", { name: "New routine" }))
			.toBeInTheDocument();
		await vi.waitFor(() => {
			expect(hooks.fetchNextPage).toHaveBeenCalledTimes(1);
		});
	});

	it("shows the search empty state without paging when no routines match", async () => {
		hooks.useRoutines.mockImplementation((args: { search?: string }) => ({
			data: { pages: [{ page: args.search ? [] : [strength] }] },
			isLoading: false,
			fetchNextPage: hooks.fetchNextPage,
			hasNextPage: false,
			isFetchingNextPage: false,
		}));

		const screen = await render(<RoutinesPage />);

		await screen
			.getByRole("searchbox", { name: "Search routines" })
			.fill("missing");

		await expect
			.element(screen.getByText("No routines found"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText('No routines match "missing"'))
			.toBeInTheDocument();
		expect(hooks.fetchNextPage).not.toHaveBeenCalled();
	});
});
