import {
	focusManager,
	onlineManager,
	QueryClientProvider,
} from "@tanstack/react-query";
import type { ReactEventHandler, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import {
	useExercise,
	useSimilarExercises,
} from "@/hooks/queries/use-exercises";
import { useGym, useGyms } from "@/hooks/queries/use-gyms";
import { useUserProfile } from "@/hooks/queries/use-user-profile";
import { queryKeys } from "@/lib/query-keys";
import {
	type FetchAnswer,
	failWith,
	holdAnswer,
	stubFetch,
	succeedWith,
} from "@/test/fetch";
import {
	createExerciseDetail,
	createExerciseSummary,
	createGym,
	createUserProfile,
	createWorkoutSet,
} from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { queryResult } from "@/test/query-result";
import { regainWindowFocus } from "@/test/window-focus";
import { ReplaceExerciseModal } from "./ReplaceExerciseModal";

type Hooks = typeof import("@/hooks");

const mockReplaceExercise = vi.fn();
const {
	mockUseSimilarExercises,
	mockUseExercise,
	mockUseGym,
	mockUseGyms,
	mockUseUserProfile,
} = vi.hoisted(() => ({
	mockUseSimilarExercises: vi.fn<Hooks["useSimilarExercises"]>(),
	mockUseExercise: vi.fn<Hooks["useExercise"]>(),
	mockUseGym: vi.fn<Hooks["useGym"]>(),
	mockUseGyms: vi.fn<Hooks["useGyms"]>(),
	mockUseUserProfile: vi.fn<Hooks["useUserProfile"]>(),
}));

vi.mock("@unpic/react", () => ({
	Image: ({
		alt,
		src,
		onError,
	}: {
		alt: string;
		src?: string;
		onError?: ReactEventHandler<HTMLImageElement>;
	}) => <img alt={alt} data-src={src} onError={onError} />,
}));

vi.mock("@/components/ui/Dialog", () => ({
	Dialog: ({
		children,
		open,
		onOpenChange,
	}: {
		children: ReactNode;
		open: boolean;
		onOpenChange?: () => void;
	}) =>
		open ? (
			<div>
				<button type="button" onClick={onOpenChange}>
					Close dialog
				</button>
				{children}
			</div>
		) : null,
	DialogBody: ({ children }: { children: ReactNode }) => <div>{children}</div>,
	DialogContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogDescription: ({ children }: { children: ReactNode }) => (
		<p>{children}</p>
	),
	DialogHeader: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));

vi.mock("@/components/ui/DropdownMenu", () => ({
	DropdownMenu: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DropdownMenuContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DropdownMenuItem: ({
		children,
		onClick,
	}: {
		children: ReactNode;
		onClick?: () => void;
	}) => (
		<button type="button" onClick={onClick}>
			{children}
		</button>
	),
	DropdownMenuSeparator: () => <hr />,
	DropdownMenuTrigger: ({ children }: { children: ReactNode }) => (
		<>{children}</>
	),
}));

vi.mock("@/hooks", () => ({
	useExercise: mockUseExercise,
	useGym: mockUseGym,
	useGyms: mockUseGyms,
	useReplaceExercise: () => ({
		mutateAsync: mockReplaceExercise,
	}),
	useSimilarExercises: mockUseSimilarExercises,
	useUserProfile: mockUseUserProfile,
}));

const mockGetMuscleGroupNames = vi.hoisted(() => vi.fn());

vi.mock("@/lib/use-exercise-lookups", () => ({
	useExerciseLookups: () => ({
		getMuscleGroupNames: mockGetMuscleGroupNames,
	}),
}));

describe("ReplaceExerciseModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockGetMuscleGroupNames.mockImplementation((ids: string[] | undefined) =>
			(ids ?? []).map((id) => id.toUpperCase()),
		);
		mockUseGym.mockReturnValue(
			queryResult.loaded(createGym({ equipmentIds: ["equipment-1"] })),
		);
		mockUseGyms.mockReturnValue(
			queryResult.loaded([createGym({ id: "gym-1", name: "Home Gym" })]),
		);
		mockUseUserProfile.mockReturnValue(
			queryResult.loaded(createUserProfile({ defaultGymId: "gym-1" })),
		);
		mockReplaceExercise.mockResolvedValue(undefined);
		mockUseExercise.mockReturnValue(
			queryResult.loaded(
				createExerciseDetail({ id: "exercise-1", primaryMuscleIds: ["chest"] }),
			),
		);
		mockUseSimilarExercises.mockReturnValue(
			queryResult.loaded([
				createExerciseSummary({
					id: "exercise-2",
					name: "Incline Press",
					primaryMuscleIds: ["chest"],
					imageUrl: "/incline.jpg",
				}),
				createExerciseSummary({
					id: "exercise-3",
					name: "Dumbbell Fly",
					primaryMuscleIds: ["chest"],
				}),
			]),
		);
	});

	it("keeps Retry focused while loading and returns focus to search after recovery", async () => {
		const recovered = queryResult.loaded([
			createExerciseSummary({ id: "exercise-2", name: "Dumbbell Press" }),
		]);
		const request = Promise.withResolvers<typeof recovered>();
		mockUseSimilarExercises.mockReturnValue(
			queryResult.failed({ refetch: () => request.promise }),
		);
		const view = () => (
			<ReplaceExerciseModal
				open
				onClose={vi.fn()}
				currentExercise={{ id: "exercise-1", name: "Bench Press" }}
				setGroupId="group-1"
			/>
		);
		const screen = await render(view());
		const retry = screen.getByRole("button", {
			name: "Retry loading exercises",
		});
		await retry.click();
		await expect.element(screen.getByText("Loading exercises…")).toBeVisible();
		await expect.element(retry).toHaveFocus();
		mockUseSimilarExercises.mockReturnValue(recovered);
		request.resolve(recovered);
		await screen.rerender(view());
		await expect
			.element(screen.getByRole("textbox", { name: "Search exercises" }))
			.toHaveFocus();
		await expect
			.element(screen.getByRole("button", { name: "Dumbbell Press" }))
			.toBeVisible();
	});

	it("shows the placeholder for a built-in exercise without an illustration", async () => {
		mockUseSimilarExercises.mockReturnValue(
			queryResult.loaded([
				createExerciseSummary({
					id: "exercise-3",
					name: "Pull-Up",
					catalogKey: "pull-up",
				}),
			]),
		);

		const screen = await render(
			<ReplaceExerciseModal
				open
				onClose={vi.fn()}
				currentExercise={{ id: "exercise-1", name: "Bench Press" }}
				setGroupId="group-1"
			/>,
		);

		await expect
			.element(
				screen
					.getByRole("button", { name: "Pull-Up" })
					.getByTestId("exercise-placeholder"),
			)
			.toBeVisible();
	});

	it("leaves out the targeted muscles when their names are not loaded", async () => {
		mockGetMuscleGroupNames.mockReturnValue([]);
		const screen = await render(
			<ReplaceExerciseModal
				open
				onClose={vi.fn()}
				currentExercise={{ id: "exercise-1", name: "Bench Press" }}
				setGroupId="group-1"
			/>,
		);

		await expect
			.element(screen.getByRole("button", { name: /Incline Press/ }))
			.toBeVisible();
		await expect
			.element(screen.getByText(/Showing exercises that target/))
			.not.toBeInTheDocument();
	});

	it("defaults to the profile gym, allows switching filters, and replaces the selected exercise", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<ReplaceExerciseModal
				open
				onClose={onClose}
				currentExercise={{
					id: "exercise-1",
					name: "Bench Press",
				}}
				setGroupId="set-group-1"
			/>,
		);

		await expect
			.element(screen.getByRole("button", { name: "Home Gym" }).nth(0))
			.toBeInTheDocument();
		expect(mockUseSimilarExercises).toHaveBeenCalledWith(
			["chest"],
			expect.objectContaining({
				equipmentIds: ["equipment-1"],
				excludeExerciseId: "exercise-1",
			}),
		);

		await userEvent.click(
			screen.getByRole("button", { name: "All Equipment" }),
		);

		await vi.waitFor(() => {
			expect(mockUseSimilarExercises).toHaveBeenLastCalledWith(
				["chest"],
				expect.objectContaining({
					equipmentIds: undefined,
				}),
			);
		});

		await userEvent.click(
			screen.getByRole("button", { name: /Incline Press/i }),
		);
		await userEvent.click(screen.getByRole("button", { name: "Replace" }));

		await vi.waitFor(() => {
			expect(mockReplaceExercise).toHaveBeenCalledWith({
				id: "set-group-1",
				exerciseId: "exercise-2",
			});
		});
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("falls back to All when the user has no default gym", async () => {
		mockUseUserProfile.mockReturnValue(queryResult.loaded(createUserProfile()));
		mockUseGyms.mockReturnValue(queryResult.loaded([]));
		mockUseGym.mockReturnValue(queryResult.disabled());

		const screen = await render(
			<ReplaceExerciseModal
				open
				onClose={vi.fn()}
				currentExercise={{
					id: "exercise-1",
					name: "Bench Press",
				}}
				setGroupId="set-group-1"
			/>,
		);

		await expect
			.element(screen.getByRole("button", { name: "All", exact: true }))
			.toBeInTheDocument();
		expect(mockUseSimilarExercises).toHaveBeenCalledWith(
			["chest"],
			expect.objectContaining({
				equipmentIds: undefined,
				excludeExerciseId: "exercise-1",
			}),
		);
	});

	it("resets search state on reopen and keeps replace disabled until a selection is made", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<ReplaceExerciseModal
				open
				onClose={onClose}
				currentExercise={{
					id: "exercise-1",
					name: "Bench Press",
				}}
				setGroupId="set-group-1"
			/>,
		);

		await expect
			.element(screen.getByRole("button", { name: "Replace" }))
			.toBeDisabled();

		await userEvent.click(
			screen.getByRole("button", { name: /Incline Press/i }),
		);
		await expect
			.element(screen.getByRole("button", { name: "Replace" }))
			.not.toBeDisabled();

		await userEvent.click(screen.getByRole("button", { name: "Replace" }));
		await vi.waitFor(() => {
			expect(mockReplaceExercise).toHaveBeenCalledWith({
				id: "set-group-1",
				exerciseId: "exercise-2",
			});
		});

		await screen.rerender(
			<ReplaceExerciseModal
				open={false}
				onClose={onClose}
				currentExercise={{
					id: "exercise-1",
					name: "Bench Press",
				}}
				setGroupId="set-group-1"
			/>,
		);
		await screen.rerender(
			<ReplaceExerciseModal
				open
				onClose={onClose}
				currentExercise={{
					id: "exercise-1",
					name: "Bench Press",
				}}
				setGroupId="set-group-1"
			/>,
		);

		await expect
			.element(screen.getByPlaceholder("Search exercises..."))
			.toHaveValue("");
		// The filter's trigger and its menu item
		await expect
			.poll(() => screen.getByRole("button", { name: "Home Gym" }).all())
			.toHaveLength(2);
		await expect
			.element(screen.getByRole("button", { name: "Replace" }))
			.toBeDisabled();
	});

	it("shows the selected exercise thumbnail and disables the action while replacing", async () => {
		let resolveReplace: (() => void) | undefined;
		mockReplaceExercise.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					resolveReplace = resolve;
				}),
		);

		const screen = await render(
			<ReplaceExerciseModal
				open
				onClose={vi.fn()}
				currentExercise={{
					id: "exercise-1",
					name: "Bench Press",
				}}
				setGroupId="set-group-1"
			/>,
		);

		await expect
			.element(screen.getByRole("img", { name: "Incline Press thumbnail" }))
			.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: /Incline Press/i }),
		);
		await userEvent.click(screen.getByRole("button", { name: "Replace" }));

		await expect
			.element(screen.getByRole("button", { name: "Replace" }))
			.toBeDisabled();

		resolveReplace?.();

		await expect
			.element(screen.getByRole("button", { name: "Replace" }))
			.toBeEnabled();
	});

	it("switches gym filters and closes through the dialog control", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<ReplaceExerciseModal
				open
				onClose={onClose}
				currentExercise={{
					id: "exercise-1",
					name: "Bench Press",
				}}
				setGroupId="set-group-1"
			/>,
		);

		await userEvent.click(
			screen.getByRole("button", { name: "All Equipment" }),
		);
		const homeGymButton = screen.getByRole("button", { name: "Home Gym" });
		await userEvent.click(homeGymButton);

		expect(mockUseSimilarExercises).toHaveBeenLastCalledWith(
			["chest"],
			expect.objectContaining({
				equipmentIds: ["equipment-1"],
			}),
		);

		await userEvent.click(screen.getByRole("button", { name: "Close dialog" }));

		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("falls back to the dumbbell placeholder when a candidate thumbnail fails and recovers when its URL changes", async () => {
		const view = () => (
			<ReplaceExerciseModal
				open
				onClose={vi.fn()}
				currentExercise={{
					id: "exercise-1",
					name: "Bench Press",
				}}
				setGroupId="set-group-1"
			/>
		);
		const screen = await render(view());

		const thumb = screen.getByRole("img", { name: "Incline Press thumbnail" });
		await expect.element(thumb).toBeInTheDocument();

		thumb.element().dispatchEvent(new Event("error"));

		await expect.element(thumb).not.toBeInTheDocument();
		const inclineOption = screen
			.getByRole("button", { name: /Incline Press/ })
			.element();
		expect(inclineOption.querySelector("svg.lucide-dumbbell")).not.toBeNull();

		mockUseSimilarExercises.mockReturnValue(
			queryResult.loaded([
				createExerciseSummary({
					id: "exercise-2",
					name: "Incline Press",
					primaryMuscleIds: ["chest"],
					imageUrl: "/incline-v2.jpg",
				}),
			]),
		);
		await screen.rerender(view());

		const recovered = screen.getByRole("img", {
			name: "Incline Press thumbnail",
		});
		await expect
			.element(recovered)
			.toHaveAttribute("data-src", "/incline-v2.jpg");
	});
});

/** A set's exercise, as a workout response returns it: no muscles. */
const { exercise } = createWorkoutSet({
	exercise: { id: "bench-press", name: "Bench Press" },
});
if (!exercise) throw new Error("The set fixture has no exercise");
const benchPress = exercise;

describe("ReplaceExerciseModal with a set's exercise", () => {
	let api: ReturnType<typeof stubFetch>;

	const DETAIL = "/api/exercises/bench-press";
	const SIMILAR = "/api/exercises/similar";
	const GYM = "/api/gyms/gym-1";
	const PROFILE = "/api/user-profile";

	const detailWith = (primaryMuscleIds: string[]) =>
		succeedWith(createExerciseDetail({ id: benchPress.id, primaryMuscleIds }));
	const detail = detailWith(["chest"]);
	const similar = succeedWith([
		createExerciseSummary({
			id: "exercise-2",
			name: "Incline Press",
			primaryMuscleIds: ["chest"],
		}),
	]);
	const gym = succeedWith(createGym({ equipmentIds: ["equipment-1"] }));
	const profile = succeedWith({ defaultGymId: "gym-1" });

	beforeEach(() => {
		vi.clearAllMocks();
		mockGetMuscleGroupNames.mockImplementation((ids: string[] | undefined) =>
			(ids ?? []).map((id) => id.toUpperCase()),
		);
		mockUseExercise.mockImplementation(useExercise);
		mockUseSimilarExercises.mockImplementation(useSimilarExercises);
		mockUseGym.mockImplementation(useGym);
		mockUseGyms.mockReturnValue(
			queryResult.loaded([createGym({ id: "gym-1", name: "Home Gym" })]),
		);
		mockUseUserProfile.mockReturnValue(
			queryResult.loaded(createUserProfile({ defaultGymId: "gym-1" })),
		);
		mockReplaceExercise.mockResolvedValue(undefined);
		api = stubFetch({
			[DETAIL]: detail,
			[SIMILAR]: similar,
			[GYM]: gym,
			[PROFILE]: profile,
		});
	});

	afterEach(() => {
		focusManager.setFocused(undefined);
		onlineManager.setOnline(true);
		vi.unstubAllGlobals();
	});

	async function renderModal(queryClient = createTestQueryClient()) {
		const view = (open: boolean) => (
			<QueryClientProvider client={queryClient}>
				<ReplaceExerciseModal
					open={open}
					onClose={vi.fn()}
					currentExercise={benchPress}
					setGroupId="set-group-1"
				/>
			</QueryClientProvider>
		);
		const screen = await render(view(true));
		return { screen, setOpen: (open: boolean) => screen.rerender(view(open)) };
	}

	it("names the exercise's primary muscles, lists exercises that target them and replaces with one", async () => {
		const { screen } = await renderModal();

		await expect
			.element(screen.getByText("Showing exercises that target: CHEST"))
			.toBeVisible();
		await screen.getByRole("button", { name: /Incline Press/ }).click();
		await screen.getByRole("button", { name: "Replace", exact: true }).click();

		expect(mockReplaceExercise).toHaveBeenCalledWith({
			id: "set-group-1",
			exerciseId: "exercise-2",
		});
		const [url] = api.calls("/api/exercises/similar");
		expect(url?.searchParams.getAll("primaryMuscleIds")).toEqual(["chest"]);
		expect(url?.searchParams.getAll("equipmentIds")).toEqual(["equipment-1"]);
		expect(url?.searchParams.get("exclude")).toBe("bench-press");
	});

	it("applies the search and the equipment filter to the list", async () => {
		const { screen } = await renderModal();

		await screen
			.getByRole("textbox", { name: "Search exercises" })
			.fill("incline");
		await screen.getByRole("button", { name: "All Equipment" }).click();

		await vi.waitFor(() => {
			const url = api.calls("/api/exercises/similar").at(-1);
			expect(url?.searchParams.get("q")).toBe("incline");
			expect(url?.searchParams.getAll("equipmentIds")).toEqual([]);
		});
	});

	it("shows a loading message while the muscles and then the list load", async () => {
		const muscles = holdAnswer();
		const list = holdAnswer();
		api.answer(DETAIL, muscles);
		api.answer(SIMILAR, list);
		const { screen } = await renderModal();
		const loading = screen.getByText("Loading exercises…");

		await expect.element(loading).toBeVisible();
		muscles.release(detail);
		await expect
			.element(screen.getByText("Showing exercises that target: CHEST"))
			.toBeVisible();
		await expect.element(loading).toBeVisible();
		list.release(similar);
		await expect
			.element(screen.getByRole("button", { name: /Incline Press/ }))
			.toBeVisible();
		await expect.element(loading).not.toBeInTheDocument();
	});

	it("shows a loading message while the muscles or the list wait for a connection", async () => {
		onlineManager.setOnline(false);
		const { screen } = await renderModal();

		await expect.element(screen.getByText("Loading exercises…")).toBeVisible();
		onlineManager.setOnline(true);
		await expect
			.element(screen.getByRole("button", { name: /Incline Press/ }))
			.toBeVisible();

		onlineManager.setOnline(false);
		await screen
			.getByRole("textbox", { name: "Search exercises" })
			.fill("incline");
		await expect.element(screen.getByText("Loading exercises…")).toBeVisible();
	});

	it.each([
		["the request fails", 500],
		["the exercise is not found", 404],
	])("offers a retry when %s while loading the muscles", async (_, status) => {
		api.answer(DETAIL, failWith(status), detail);
		const { screen } = await renderModal();

		await expect
			.element(screen.getByText("Could not load similar exercises."))
			.toBeVisible();
		await screen
			.getByRole("button", { name: "Retry loading exercises" })
			.click();

		await expect
			.element(screen.getByRole("button", { name: /Incline Press/ }))
			.toBeVisible();
		await expect
			.element(screen.getByRole("textbox", { name: "Search exercises" }))
			.toHaveFocus();
	});

	it("keeps the retry for a missing exercise when refetching it fails", async () => {
		api.answer(DETAIL, failWith(404), failWith());
		const { screen } = await renderModal(
			createTestQueryClient({
				defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
			}),
		);
		const error = screen.getByText("Could not load similar exercises.");
		const retry = screen.getByRole("button", {
			name: "Retry loading exercises",
		});
		await expect.element(error).toBeVisible();

		regainWindowFocus();

		await vi.waitFor(() =>
			expect(api.calls("/api/exercises/bench-press")).toHaveLength(2),
		);
		await expect.element(retry).toHaveAttribute("aria-disabled", "false");
		await expect.element(error).toBeVisible();
	});

	it("offers a working retry when the list fails after the muscles were retried", async () => {
		api.answer(DETAIL, failWith(), detail);
		api.answer(SIMILAR, failWith(), similar);
		const { screen } = await renderModal();
		const retry = screen.getByRole("button", {
			name: "Retry loading exercises",
		});

		await retry.click();
		await vi.waitFor(() =>
			expect(api.calls("/api/exercises/similar")).toHaveLength(1),
		);
		await expect
			.element(screen.getByText("Could not load similar exercises."))
			.toBeVisible();
		await retry.click();

		await expect
			.element(screen.getByRole("button", { name: /Incline Press/ }))
			.toBeVisible();
	});

	it("says there is nothing to match when the exercise has no primary muscles", async () => {
		api.answer(DETAIL, detailWith([]));
		const { screen } = await renderModal();

		await expect
			.element(screen.getByText("No similar exercises are available."))
			.toBeVisible();
		await expect
			.element(screen.getByText(/Showing exercises that target/))
			.not.toBeInTheDocument();
		expect(api.calls("/api/exercises/similar")).toHaveLength(0);
	});

	it("waits for the gym's equipment before listing exercises", async () => {
		const equipment = holdAnswer();
		api.answer(GYM, equipment);
		const { screen } = await renderModal();

		await expect
			.element(screen.getByText("Showing exercises that target: CHEST"))
			.toBeVisible();
		await expect.element(screen.getByText("Loading exercises…")).toBeVisible();
		expect(api.calls("/api/exercises/similar")).toHaveLength(0);

		equipment.release(gym);

		await expect
			.element(screen.getByRole("button", { name: /Incline Press/ }))
			.toBeVisible();
		const [url] = api.calls("/api/exercises/similar");
		expect(url?.searchParams.getAll("equipmentIds")).toEqual(["equipment-1"]);
	});

	it("offers a working retry when the gym's equipment cannot be loaded", async () => {
		api.answer(GYM, failWith(), gym);
		const { screen } = await renderModal();

		await expect
			.element(screen.getByText("Could not load the gym's equipment."))
			.toBeVisible();
		expect(api.calls("/api/exercises/similar")).toHaveLength(0);
		await screen
			.getByRole("button", { name: "Retry loading equipment" })
			.click();

		await expect
			.element(screen.getByRole("button", { name: /Incline Press/ }))
			.toBeVisible();
		await expect
			.element(screen.getByRole("textbox", { name: "Search exercises" }))
			.toHaveFocus();
		const [url] = api.calls("/api/exercises/similar");
		expect(url?.searchParams.getAll("equipmentIds")).toEqual(["equipment-1"]);
	});

	it("lists all equipment when the gym cannot be loaded and All Equipment is chosen", async () => {
		api.answer(GYM, failWith());
		const { screen } = await renderModal();
		const gymError = screen.getByText("Could not load the gym's equipment.");
		await expect.element(gymError).toBeVisible();

		await screen.getByRole("button", { name: "All Equipment" }).click();

		await expect
			.element(screen.getByRole("button", { name: /Incline Press/ }))
			.toBeVisible();
		await expect.element(gymError).not.toBeInTheDocument();
		const [url] = api.calls("/api/exercises/similar");
		expect(url?.searchParams.getAll("equipmentIds")).toEqual([]);
	});

	it("stops waiting on a gym retry once All Equipment is chosen", async () => {
		api.answer(GYM, failWith(), holdAnswer());
		const { screen } = await renderModal();
		const retry = screen.getByRole("button", {
			name: "Retry loading equipment",
		});
		await retry.click();
		await expect.element(screen.getByText("Loading exercises…")).toBeVisible();

		await screen.getByRole("button", { name: "All Equipment" }).click();

		await expect
			.element(screen.getByRole("button", { name: /Incline Press/ }))
			.toBeVisible();
		await expect
			.element(screen.getByText("Loading exercises…"))
			.not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();
	});

	it("clears the selection when the equipment filter changes", async () => {
		const { screen } = await renderModal();
		const option = screen.getByRole("button", { name: /Incline Press/ });
		const replace = screen.getByRole("button", {
			name: "Replace",
			exact: true,
		});
		await screen.getByRole("button", { name: "All Equipment" }).click();
		await option.click();
		await expect.element(replace).toBeEnabled();

		// The menu item: the filter's trigger now reads "All"
		await screen.getByRole("button", { name: "Home Gym" }).click();

		await expect.element(option).toHaveAttribute("aria-pressed", "false");
		await expect.element(replace).toBeDisabled();

		// Going back doesn't bring back the earlier selection
		await screen.getByRole("button", { name: "All Equipment" }).click();
		await expect.element(option).toHaveAttribute("aria-pressed", "false");
		await expect.element(replace).toBeDisabled();
	});

	/**
	 * Fails a focused Retry's refetch on window focus, then lets a second one
	 * succeed.
	 */
	async function refetchOnWindowFocus({
		errorText,
		retryName,
		respondWith,
		success,
	}: {
		errorText: string;
		retryName: string;
		respondWith: (answer: FetchAnswer) => void;
		success: FetchAnswer;
	}) {
		respondWith(failWith());
		const { screen } = await renderModal();
		const error = screen.getByText(errorText);
		const retry = screen.getByRole("button", { name: retryName });
		await expect.element(error).toBeVisible();
		(retry.element() as HTMLElement).focus();
		const button = retry.element();

		for (const outcome of [failWith(), success]) {
			const refetch = holdAnswer();
			respondWith(refetch);
			regainWindowFocus();

			await expect.element(retry).toHaveAttribute("aria-disabled", "true");
			await expect.element(error).toBeVisible();
			await expect.element(retry).toHaveFocus();
			expect(retry.element()).toBe(button);
			refetch.release(outcome);
			if (outcome !== success) {
				await expect.element(retry).toHaveAttribute("aria-disabled", "false");
				await expect.element(error).toBeVisible();
				await expect.element(retry).toHaveFocus();
			}
		}

		await expect.element(error).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("textbox", { name: "Search exercises" }))
			.toHaveFocus();
		return screen;
	}

	it.each([
		{
			what: "the exercise's muscles",
			errorText: "Could not load similar exercises.",
			retryName: "Retry loading exercises",
			respondWith: (answer: FetchAnswer) => {
				api.answer(DETAIL, answer);
			},
			success: detail,
		},
		{
			what: "the gym's equipment",
			errorText: "Could not load the gym's equipment.",
			retryName: "Retry loading equipment",
			respondWith: (answer: FetchAnswer) => {
				api.answer(GYM, answer);
			},
			success: gym,
		},
		{
			what: "the similar list",
			errorText: "Could not load similar exercises.",
			retryName: "Retry loading exercises",
			respondWith: (answer: FetchAnswer) => {
				api.answer(SIMILAR, answer);
			},
			success: similar,
		},
	])(
		"keeps the focused retry while $what is refetched on window focus, and recovers",
		async ({ what, ...scenario }) => {
			const screen = await refetchOnWindowFocus(scenario);

			await expect
				.element(screen.getByRole("button", { name: /Incline Press/ }))
				.toBeVisible();
		},
	);

	it("drops a retry for one gym when another is chosen", async () => {
		mockUseGyms.mockReturnValue(
			queryResult.loaded([
				createGym({ id: "gym-1", name: "Home Gym" }),
				createGym({ id: "gym-2", name: "Club" }),
			]),
		);
		api.answer(GYM, failWith(), holdAnswer());
		api.answer("/api/gyms/gym-2", failWith());
		const { screen } = await renderModal();
		const retry = screen.getByRole("button", {
			name: "Retry loading equipment",
		});
		await retry.click();

		await screen.getByRole("button", { name: "Club" }).click();

		await expect
			.element(screen.getByText("Could not load the gym's equipment."))
			.toBeVisible();
		await expect.element(retry).toHaveAttribute("aria-disabled", "false");
	});

	it("offers no retry on returning from a failed search to a cached list", async () => {
		const { screen } = await renderModal(
			createTestQueryClient({
				defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
			}),
		);
		const option = screen.getByRole("button", { name: /Incline Press/ });
		const search = screen.getByRole("textbox", { name: "Search exercises" });
		await expect.element(option).toBeVisible();
		api.answer(SIMILAR, failWith());
		await search.fill("zz");
		const retry = screen.getByRole("button", {
			name: "Retry loading exercises",
		});
		await expect.element(retry).toBeVisible();

		api.answer(SIMILAR, holdAnswer());
		await search.fill("");

		await expect.element(option).toBeVisible();
		await expect.element(retry).not.toBeInTheDocument();
		await expect
			.element(screen.getByText("Loading exercises…"))
			.not.toBeInTheDocument();
	});

	it("loads nothing until it is opened", async () => {
		const queryClient = createTestQueryClient();
		await render(
			<QueryClientProvider client={queryClient}>
				<ReplaceExerciseModal
					open={false}
					onClose={vi.fn()}
					currentExercise={benchPress}
					setGroupId="set-group-1"
				/>
			</QueryClientProvider>,
		);

		expect(api.calls()).toHaveLength(0);
	});

	describe("with the profile still to be fetched", () => {
		beforeEach(() => {
			mockUseUserProfile.mockImplementation(useUserProfile);
		});

		const profileError = "Could not load your default gym.";
		const profileRetry = "Retry loading default gym";

		it("lists nothing, not even cached results, until the profile loads", async () => {
			const request = holdAnswer();
			api.answer(PROFILE, request);
			const queryClient = createTestQueryClient();
			queryClient.setQueryData(
				queryKeys.exercises.similar({
					primaryMuscleIds: ["chest"],
					excludeExerciseId: benchPress.id,
				}),
				[createExerciseSummary({ id: "leg-press", name: "Leg Press" })],
			);
			const { screen } = await renderModal(queryClient);
			const loading = screen.getByText("Loading exercises…");

			await expect
				.element(screen.getByText("Showing exercises that target: CHEST"))
				.toBeVisible();
			await expect.element(loading).toBeVisible();
			await expect
				.element(screen.getByRole("button", { name: /Leg Press/ }))
				.not.toBeInTheDocument();
			await expect
				.element(screen.getByRole("button", { name: "Default gym" }))
				.toBeVisible();
			await expect
				.element(screen.getByRole("button", { name: "All", exact: true }))
				.not.toBeInTheDocument();
			expect(api.calls("/api/exercises/similar")).toHaveLength(0);

			request.release(profile);

			await expect
				.element(screen.getByRole("button", { name: /Incline Press/ }))
				.toBeVisible();
			await expect.element(loading).not.toBeInTheDocument();
			const [url] = api.calls("/api/exercises/similar");
			expect(url?.searchParams.getAll("equipmentIds")).toEqual(["equipment-1"]);
		});

		it("says the default gym could not be loaded and applies it after a retry", async () => {
			const retried = holdAnswer();
			api.answer(PROFILE, failWith(), retried);
			const { screen } = await renderModal();
			const error = screen.getByText(profileError);
			const retry = screen.getByRole("button", { name: profileRetry });

			await expect.element(error).toBeVisible();
			expect(api.calls("/api/exercises/similar")).toHaveLength(0);
			await retry.click();
			await expect
				.element(screen.getByText("Loading exercises…"))
				.toBeVisible();
			await expect.element(retry).toHaveFocus();
			retried.release(profile);

			await expect
				.element(screen.getByRole("button", { name: /Incline Press/ }))
				.toBeVisible();
			await expect.element(error).not.toBeInTheDocument();
			await expect.element(retry).not.toBeInTheDocument();
			await expect
				.element(screen.getByRole("textbox", { name: "Search exercises" }))
				.toHaveFocus();
			const [url] = api.calls("/api/exercises/similar");
			expect(url?.searchParams.getAll("equipmentIds")).toEqual(["equipment-1"]);
		});

		it("keeps the focused retry while the profile is refetched on window focus, and recovers", async () => {
			const screen = await refetchOnWindowFocus({
				errorText: profileError,
				retryName: profileRetry,
				respondWith: (answer) => {
					api.answer(PROFILE, answer);
				},
				success: profile,
			});

			await expect
				.element(screen.getByRole("button", { name: /Incline Press/ }))
				.toBeVisible();
		});

		it("leaves focus on a retry that stays for the default gym once the muscles recover", async () => {
			api.answer(DETAIL, failWith());
			api.answer(PROFILE, failWith());
			const { screen } = await renderModal();
			const retry = screen.getByRole("button", { name: /^Retry loading/ });
			await expect.element(retry).toHaveTextContent("Retry loading exercises");
			await expect.poll(() => api.calls("/api/user-profile")).toHaveLength(1);
			(retry.element() as HTMLElement).focus();

			const profileRefetch = holdAnswer();
			api.answer(DETAIL, detail);
			api.answer(PROFILE, profileRefetch);
			regainWindowFocus();

			await expect
				.element(retry)
				.toHaveTextContent("Retry loading default gym");
			await expect.element(retry).toHaveFocus();

			profileRefetch.release(profile);

			await expect.element(retry).not.toBeInTheDocument();
			await expect
				.element(screen.getByRole("textbox", { name: "Search exercises" }))
				.toHaveFocus();
		});

		it.each([
			["is pending", holdAnswer()],
			["has failed", failWith()],
		])(
			"lists every exercise when All Equipment is chosen while the profile %s",
			async (_, answer) => {
				api.answer(PROFILE, answer);
				const { screen } = await renderModal();

				await screen.getByRole("button", { name: "All Equipment" }).click();

				await expect
					.element(screen.getByRole("button", { name: /Incline Press/ }))
					.toBeVisible();
				await expect
					.element(screen.getByText(profileError))
					.not.toBeInTheDocument();
				await expect
					.element(screen.getByText("Loading exercises…"))
					.not.toBeInTheDocument();
				const [url] = api.calls("/api/exercises/similar");
				expect(url?.searchParams.getAll("equipmentIds")).toEqual([]);
			},
		);

		it("applies a chosen gym while a profile retry is still pending", async () => {
			api.answer(PROFILE, failWith(), holdAnswer());
			const { screen } = await renderModal();
			const retry = screen.getByRole("button", { name: profileRetry });
			await retry.click();

			await screen.getByRole("button", { name: "Home Gym" }).click();

			await expect
				.element(screen.getByRole("button", { name: /Incline Press/ }))
				.toBeVisible();
			await expect
				.element(screen.getByText("Loading exercises…"))
				.not.toBeInTheDocument();
			await expect.element(retry).not.toBeInTheDocument();
		});
	});

	describe("with the gym list still to be fetched", () => {
		const listError = "Could not load your gyms.";
		const GYM_LIST = "/api/gyms";
		const gymList = succeedWith([createGym({ id: "gym-1", name: "Home Gym" })]);

		beforeEach(() => {
			mockUseGyms.mockImplementation(useGyms);
			api.answer(GYM_LIST, gymList);
		});

		it.each([
			["is pending", holdAnswer()],
			["has failed", failWith()],
		])(
			"does not read All while the gym list %s, and still offers All Equipment",
			async (_, answer) => {
				api.answer(GYM_LIST, answer);
				const { screen } = await renderModal();
				const all = screen.getByRole("button", { name: "All", exact: true });

				await expect
					.element(screen.getByRole("button", { name: /Incline Press/ }))
					.toBeVisible();
				await expect
					.element(screen.getByRole("button", { name: "Default gym" }))
					.toBeVisible();
				await expect.element(all).not.toBeInTheDocument();
				const [url] = api.calls("/api/exercises/similar");
				expect(url?.searchParams.getAll("equipmentIds")).toEqual([
					"equipment-1",
				]);

				await screen.getByRole("button", { name: "All Equipment" }).click();

				await expect.element(all).toBeVisible();
				await vi.waitFor(() => {
					const last = api.calls("/api/exercises/similar").at(-1);
					expect(last?.searchParams.getAll("equipmentIds")).toEqual([]);
				});
			},
		);

		it("keeps the focused retry while the gym list is refetched on window focus, and recovers", async () => {
			const screen = await refetchOnWindowFocus({
				errorText: listError,
				retryName: "Retry loading gyms",
				respondWith: (answer) => {
					api.answer(GYM_LIST, answer);
				},
				success: gymList,
			});

			// The filter's trigger and its menu item
			await expect
				.poll(() => screen.getByRole("button", { name: "Home Gym" }).all())
				.toHaveLength(2);
		});

		it("says the gym list could not be loaded and restores it after a retry", async () => {
			const retried = holdAnswer();
			api.answer(GYM_LIST, failWith(), retried);
			const { screen } = await renderModal();
			const error = screen.getByText(listError);
			const retry = screen.getByRole("button", {
				name: "Retry loading gyms",
			});
			await expect.element(error).toBeVisible();

			await retry.click();
			await expect.element(screen.getByText("Loading gyms…")).toBeVisible();
			await expect.element(retry).toHaveFocus();
			retried.release(gymList);

			// The filter's trigger and its menu item
			await expect
				.poll(() => screen.getByRole("button", { name: "Home Gym" }).all())
				.toHaveLength(2);
			await expect.element(error).not.toBeInTheDocument();
			await expect.element(retry).not.toBeInTheDocument();
			await expect
				.element(screen.getByRole("textbox", { name: "Search exercises" }))
				.toHaveFocus();
		});
	});
});
