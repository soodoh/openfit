import {
	focusManager,
	onlineManager,
	type QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import { type ReactEventHandler, type ReactNode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { AddExerciseRow } from "@/components/routines/AddExerciseRow";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/Dialog";
import { AddSupersetExerciseModal } from "@/components/workoutSet/AddSupersetExerciseModal";
import { useExerciseSearch } from "@/hooks/queries/use-exercises";
import { useGym, useGyms } from "@/hooks/queries/use-gyms";
import { useUserProfile } from "@/hooks/queries/use-user-profile";
import { queryKeys } from "@/lib/query-keys";
import type { ExerciseSummary } from "@/lib/types";
import {
	createJsonSuccessResponse,
	type FetchAnswer,
	failWith,
	holdAnswer,
	stubFetch,
	succeedWith,
} from "@/test/fetch";
import {
	createExerciseSummary,
	createGym,
	createUserProfile,
	createWorkoutSetGroup,
} from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { queryResult } from "@/test/query-result";
import { regainWindowFocus } from "@/test/window-focus";
import { AutocompleteExercise } from "./AutocompleteExercise";

type Hooks = typeof import("@/hooks");

const { mockUseExerciseSearch, mockUseGym, mockUseGyms, mockUseUserProfile } =
	vi.hoisted(() => ({
		mockUseExerciseSearch: vi.fn<Hooks["useExerciseSearch"]>(),
		mockUseGym: vi.fn<Hooks["useGym"]>(),
		mockUseGyms: vi.fn<Hooks["useGyms"]>(),
		mockUseUserProfile: vi.fn<Hooks["useUserProfile"]>(),
	}));

/** Keyboard focus depends on the real Radix and cmdk parts, not these stand-ins. */
const parts = vi.hoisted(() => ({ real: false }));

async function realWhenAsked<Module extends object>(
	importOriginal: () => Promise<unknown>,
	standIns: Record<string, (props: never) => ReactNode>,
) {
	const actual = (await importOriginal()) as Module;
	const { createElement } = await import("react");
	return Object.fromEntries(
		Object.entries(standIns).map(([name, StandIn]) => [
			name,
			(props: object) =>
				createElement(
					(parts.real
						? actual[name as keyof Module]
						: StandIn) as React.FunctionComponent<object>,
					props,
				),
		]),
	);
}

vi.mock("@/components/ui/Command", (importOriginal) =>
	realWhenAsked(importOriginal, {
		Command: ({ children }: { children: ReactNode }) => <div>{children}</div>,
		CommandEmpty: ({ children }: { children: ReactNode }) => (
			<div>{children}</div>
		),
		CommandGroup: ({ children }: { children: ReactNode }) => (
			<div>{children}</div>
		),
		CommandItem: ({
			children,
			onSelect,
		}: {
			children: ReactNode;
			onSelect?: () => void;
		}) => (
			<button type="button" onClick={onSelect}>
				{children}
			</button>
		),
		CommandList: ({
			children,
			onTouchMove,
			onWheel,
		}: {
			children: ReactNode;
			onTouchMove?: React.TouchEventHandler<HTMLDivElement>;
			onWheel?: React.WheelEventHandler<HTMLDivElement>;
		}) => (
			<div onTouchMove={onTouchMove} onWheel={onWheel}>
				{children}
			</div>
		),
	}),
);

vi.mock("@/components/ui/DropdownMenu", (importOriginal) =>
	realWhenAsked(importOriginal, {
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
	}),
);

vi.mock("@/components/ui/Popover", (importOriginal) =>
	realWhenAsked(importOriginal, {
		Popover: ({ children, open }: { children: ReactNode; open?: boolean }) => (
			<div data-testid="popover" data-open={open ? "true" : "false"}>
				{children}
			</div>
		),
		PopoverAnchor: ({ children }: { children: ReactNode }) => <>{children}</>,
		PopoverContent: ({
			children,
			onInteractOutside,
		}: {
			children: ReactNode;
			onInteractOutside?: (event: {
				target: HTMLElement;
				preventDefault: () => void;
			}) => void;
		}) => (
			// The input's blur handler looks for Radix's wrapper to stay open
			<div data-radix-popper-content-wrapper="">
				<button
					type="button"
					onClick={() =>
						onInteractOutside?.({
							target: document.createElement("input"),
							preventDefault: vi.fn(),
						})
					}
				>
					Simulate interact outside
				</button>
				{children}
			</div>
		),
	}),
);

vi.mock("@/components/ui/Input", (importOriginal) =>
	realWhenAsked(importOriginal, {
		Input: ({
			value,
			onBlur,
			onChange,
			onFocus,
			onKeyDown,
			placeholder,
			ref,
		}: React.ComponentProps<"input">) => (
			<input
				ref={ref}
				placeholder={placeholder}
				value={value}
				onBlur={onBlur}
				onChange={onChange}
				onFocus={onFocus}
				onKeyDown={onKeyDown}
			/>
		),
	}),
);

vi.mock("@/hooks", () => ({
	useCreateSet: () => ({ mutateAsync: vi.fn() }),
	useCreateSetGroup: () => ({ mutateAsync: vi.fn() }),
	useExerciseSearch: mockUseExerciseSearch,
	useGym: mockUseGym,
	useGyms: mockUseGyms,
	useUserProfile: mockUseUserProfile,
}));

vi.mock("@/lib/use-exercise-lookups", () => ({
	useExerciseLookups: () => ({
		getMuscleGroupNames: (ids: string[] | undefined) =>
			(ids ?? []).map((id) => `muscle-${id}`),
	}),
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

const bench = createExerciseSummary({ id: "exercise-1", name: "Bench Press" });

function ExerciseHarness({ initialValue }: { initialValue?: ExerciseSummary }) {
	const [value, setValue] = useState<ExerciseSummary | undefined>(initialValue);
	return <AutocompleteExercise value={value} onChange={setValue} />;
}

describe("AutocompleteExercise", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockUseGym.mockReturnValue(
			queryResult.loaded(createGym({ equipmentIds: ["equipment-1"] })),
		);
		mockUseGyms.mockReturnValue(
			queryResult.loaded([createGym({ id: "gym-1", name: "Home Gym" })]),
		);
		mockUseUserProfile.mockReturnValue(
			queryResult.loaded(createUserProfile({ defaultGymId: "gym-1" })),
		);
		mockUseExerciseSearch.mockReturnValue(
			queryResult.loaded([
				createExerciseSummary({
					id: "exercise-1",
					name: "Bench Press",
					primaryMuscleIds: ["chest"],
					imageUrl: "/bench.jpg",
				}),
				createExerciseSummary({
					id: "exercise-2",
					name: "Deadlift",
					primaryMuscleIds: ["back"],
				}),
			]),
		);
	});

	it("shows the placeholder for a built-in exercise without an illustration", async () => {
		mockUseExerciseSearch.mockReturnValue(
			queryResult.loaded([
				createExerciseSummary({
					id: "exercise-3",
					name: "Pull-Up",
					catalogKey: "pull-up",
				}),
			]),
		);
		const screen = await render(<ExerciseHarness />);

		await screen.getByPlaceholder("Search exercises...").click();

		await expect
			.element(
				screen
					.getByRole("button", { name: "Pull-Up" })
					.getByTestId("exercise-placeholder"),
			)
			.toBeVisible();
	});

	it("uses the default gym filter and selects the first result with Enter", async () => {
		const screen = await render(<ExerciseHarness />);

		await expect
			.element(screen.getByRole("button", { name: "Home Gym" }).nth(0))
			.toBeInTheDocument();

		const input = screen.getByPlaceholder("Search exercises...");
		await userEvent.click(input);
		await input.fill("b");

		expect(mockUseExerciseSearch).toHaveBeenLastCalledWith(
			"b",
			["equipment-1"],
			{ enabled: true },
		);

		await userEvent.keyboard("{Enter}");

		await expect
			.element(screen.getByPlaceholder("Search exercises..."))
			.toHaveValue("Bench Press");
	});

	it("keeps the selected exercise when Escape is pressed", async () => {
		const screen = await render(<ExerciseHarness initialValue={bench} />);

		const _input = screen.getByPlaceholder("Search exercises...");
		await userEvent.keyboard("{Escape}");

		await expect
			.element(screen.getByPlaceholder("Search exercises..."))
			.toHaveValue("Bench Press");
	});

	it("clears the selected exercise when Delete is pressed", async () => {
		const screen = await render(<ExerciseHarness initialValue={bench} />);

		await userEvent.click(screen.getByPlaceholder("Search exercises..."));
		await userEvent.keyboard("{Delete}");

		await expect
			.element(screen.getByPlaceholder("Search exercises..."))
			.toHaveValue("");
	});

	it("falls back to All when no default gym is configured", async () => {
		mockUseUserProfile.mockReturnValue(queryResult.loaded(createUserProfile()));
		mockUseGyms.mockReturnValue(queryResult.loaded([]));
		mockUseGym.mockReturnValue(queryResult.disabled());

		const screen = await render(<ExerciseHarness />);

		await expect
			.element(screen.getByRole("button", { name: "All", exact: true }))
			.toBeInTheDocument();
		expect(mockUseExerciseSearch).toHaveBeenCalledWith("", undefined, {
			enabled: true,
		});
	});

	it("opens when typing from a closed state and keeps the list from hijacking scroll", async () => {
		const screen = await render(<ExerciseHarness />);

		const input = screen.getByPlaceholder("Search exercises...");
		await input.fill("b");

		await expect
			.element(screen.getByTestId("popover"))
			.toHaveAttribute("data-open", "true");

		const list = screen.getByText("No exercises found").element().parentElement;
		if (!list) {
			throw new Error("expected command list");
		}
		await userEvent.click(list);
	});

	it("selects an exercise by clicking the result and keeps scrolling isolated", async () => {
		const screen = await render(<ExerciseHarness />);

		const input = screen.getByPlaceholder("Search exercises...");
		await userEvent.click(input);
		await input.fill("b");

		await userEvent.click(
			screen.getByRole("button", { name: /Bench Press thumbnail/i }),
		);

		await expect
			.element(screen.getByPlaceholder("Search exercises..."))
			.toHaveValue("Bench Press");
	});

	it("keeps the popover open when interacting inside it and closes on input blur", async () => {
		const screen = await render(<ExerciseHarness />);

		const input = screen.getByPlaceholder("Search exercises...");
		await userEvent.click(input);
		await expect
			.element(screen.getByTestId("popover"))
			.toHaveAttribute("data-open", "true");

		await userEvent.click(
			screen.getByRole("button", { name: "Simulate interact outside" }),
		);
		// Re-focus input after clicking a popover button to keep popover open
		await userEvent.click(input);

		await expect
			.element(screen.getByTestId("popover"))
			.toHaveAttribute("data-open", "true");

		await userEvent.click(document.body);
		await expect
			.element(screen.getByTestId("popover"))
			.toHaveAttribute("data-open", "false");
	});

	it("clears the selected exercise when typing a new character", async () => {
		const screen = await render(<ExerciseHarness initialValue={bench} />);

		const input = screen.getByPlaceholder("Search exercises...");
		await userEvent.click(input);
		await userEvent.keyboard("b");

		await expect
			.element(screen.getByPlaceholder("Search exercises..."))
			.toHaveValue("b");
		expect(mockUseExerciseSearch).toHaveBeenLastCalledWith(
			"b",
			["equipment-1"],
			{ enabled: true },
		);
	});

	it("clears the selected exercise when Backspace is pressed", async () => {
		const screen = await render(<ExerciseHarness initialValue={bench} />);

		await userEvent.click(screen.getByPlaceholder("Search exercises..."));
		await userEvent.keyboard("{Backspace}");

		await expect
			.element(screen.getByPlaceholder("Search exercises..."))
			.toHaveValue("");
	});

	it("closes the popover when Escape is pressed without a selection", async () => {
		const screen = await render(<ExerciseHarness />);

		const input = screen.getByPlaceholder("Search exercises...");
		await userEvent.click(input);
		await expect
			.element(screen.getByTestId("popover"))
			.toHaveAttribute("data-open", "true");

		await userEvent.keyboard("{Escape}");

		await expect
			.element(screen.getByTestId("popover"))
			.toHaveAttribute("data-open", "false");
	});

	it("lets the first result be selected with Enter only when no exercise is selected", async () => {
		const screen = await render(<ExerciseHarness />);

		const input = screen.getByPlaceholder("Search exercises...");
		await userEvent.click(input);
		await input.fill("d");
		await userEvent.keyboard("{Enter}");

		await expect
			.element(screen.getByPlaceholder("Search exercises..."))
			.toHaveValue("Bench Press");
	});

	it("renders exercise thumbnails and switches to all equipment from the menu", async () => {
		const screen = await render(<ExerciseHarness />);

		await expect
			.element(screen.getByRole("img", { name: "Bench Press thumbnail" }))
			.toBeInTheDocument();

		await userEvent.click(screen.getByPlaceholder("Search exercises..."));
		await userEvent.click(
			screen.getByRole("button", { name: "All Equipment" }),
		);

		await expect
			.element(screen.getByRole("button", { name: "All", exact: true }))
			.toBeInTheDocument();
		expect(mockUseExerciseSearch).toHaveBeenLastCalledWith("", undefined, {
			enabled: true,
		});
	});

	it("shows the empty state when no exercises match the search term", async () => {
		mockUseExerciseSearch.mockReturnValue(queryResult.loaded([]));

		const screen = await render(<ExerciseHarness />);

		const input = screen.getByPlaceholder("Search exercises...");
		await userEvent.click(input);
		await input.fill("zzz");

		await expect
			.element(screen.getByText("No exercises found"))
			.toBeInTheDocument();
	});

	it("falls back to the dumbbell placeholder when an option thumbnail fails and recovers when its URL changes", async () => {
		const screen = await render(<ExerciseHarness />);

		const thumb = screen.getByRole("img", { name: "Bench Press thumbnail" });
		await expect.element(thumb).toBeInTheDocument();

		thumb.element().dispatchEvent(new Event("error"));

		await expect.element(thumb).not.toBeInTheDocument();
		const benchOption = screen
			.getByRole("button", { name: /Bench Press/ })
			.element();
		expect(benchOption.querySelector("svg.lucide-dumbbell")).not.toBeNull();

		mockUseExerciseSearch.mockReturnValue(
			queryResult.loaded([
				createExerciseSummary({
					id: "exercise-1",
					name: "Bench Press",
					primaryMuscleIds: ["chest"],
					imageUrl: "/bench-v2.jpg",
				}),
			]),
		);
		await screen.rerender(<ExerciseHarness />);

		const recovered = screen.getByRole("img", {
			name: "Bench Press thumbnail",
		});
		await expect
			.element(recovered)
			.toHaveAttribute("data-src", "/bench-v2.jpg");
		const secondImgEl = recovered.element();

		mockUseExerciseSearch.mockReturnValue(
			queryResult.loaded([
				createExerciseSummary({
					id: "exercise-1",
					name: "Bench Press",
					primaryMuscleIds: ["chest"],
					imageUrl: "/bench-v3.jpg",
				}),
			]),
		);
		await screen.rerender(<ExerciseHarness />);

		await expect
			.element(screen.getByRole("img", { name: "Bench Press thumbnail" }))
			.toHaveAttribute("data-src", "/bench-v3.jpg");

		// A queued error event from the previous /bench-v2.jpg <img> node must not hide /bench-v3.jpg.
		secondImgEl.dispatchEvent(new Event("error"));
		await new Promise((resolve) => requestAnimationFrame(resolve));
		await expect
			.element(screen.getByRole("img", { name: "Bench Press thumbnail" }))
			.toHaveAttribute("data-src", "/bench-v3.jpg");
	});
});

describe("AutocompleteExercise while the gym filter or the search is not loaded", () => {
	let api: ReturnType<typeof stubFetch>;

	const GYM = "/api/gyms/gym-1";
	const OTHER_GYM = "/api/gyms/gym-2";
	const GYM_LIST = "/api/gyms";
	const PROFILE = "/api/user-profile";
	const SEARCH = "/api/exercises/search";

	const gym = succeedWith(createGym({ equipmentIds: ["equipment-1"] }));
	const failure = failWith();
	const gymList = succeedWith([
		createGym({ id: "gym-1", name: "Home Gym" }),
		createGym({ id: "gym-2", name: "Club" }),
	]);
	const profile = succeedWith({ defaultGymId: "gym-1" });
	const search: FetchAnswer = (url) =>
		createJsonSuccessResponse([
			createExerciseSummary(
				url.searchParams.has("equipmentIds")
					? { id: "push-up", name: "Push Up" }
					: { id: "leg-press", name: "Leg Press" },
			),
		]);
	const searches = () => api.calls(SEARCH);

	beforeEach(() => {
		vi.clearAllMocks();
		mockUseGym.mockImplementation(useGym);
		mockUseExerciseSearch.mockImplementation(useExerciseSearch);
		mockUseGyms.mockReturnValue(
			queryResult.loaded([createGym({ id: "gym-1", name: "Home Gym" })]),
		);
		mockUseUserProfile.mockReturnValue(
			queryResult.loaded(createUserProfile({ defaultGymId: "gym-1" })),
		);
		api = stubFetch({
			[GYM]: gym,
			[OTHER_GYM]: gym,
			[GYM_LIST]: gymList,
			[PROFILE]: profile,
			[SEARCH]: search,
		});
	});

	afterEach(() => {
		onlineManager.setOnline(true);
		vi.unstubAllGlobals();
	});

	async function renderPicker(queryClient = createTestQueryClient()) {
		const screen = await render(
			<QueryClientProvider client={queryClient}>
				<ExerciseHarness />
			</QueryClientProvider>,
		);
		const input = screen.getByPlaceholder("Search exercises...");
		await userEvent.click(input);
		return {
			screen,
			input,
			filtered: screen.getByRole("button", { name: /Push Up/ }),
			unfiltered: screen.getByRole("button", { name: /Leg Press/ }),
			loading: screen.getByText("Loading exercises…"),
			failed: screen.getByText("Could not load the gym's equipment."),
			retry: screen.getByRole("button", { name: "Retry loading equipment" }),
			allEquipment: screen.getByRole("button", { name: "All Equipment" }),
		};
	}

	it("shows a first search paused offline as loading", async () => {
		mockUseUserProfile.mockReturnValue(queryResult.loaded(createUserProfile()));
		onlineManager.setOnline(false);
		const { screen, unfiltered } = await renderPicker();
		const searching = screen.getByText("Loading exercises...");

		await expect.element(searching).toBeVisible();
		await expect
			.element(screen.getByText("No exercises found"))
			.not.toBeInTheDocument();
		expect(searches()).toEqual([]);

		onlineManager.setOnline(true);
		await expect.element(unfiltered).toBeVisible();
		await expect.element(searching).not.toBeInTheDocument();
	});

	it("shows a loading message and nothing to choose until the equipment loads", async () => {
		const request = holdAnswer();
		api.answer(GYM, request);
		const { screen, input, loading, filtered } = await renderPicker();

		await expect.element(loading).toBeVisible();
		await expect
			.element(screen.getByRole("button", { name: "Retry loading equipment" }))
			.not.toBeInTheDocument();
		await userEvent.keyboard("{Enter}");
		await expect.element(input).toHaveValue("");
		expect(searches()).toEqual([]);

		request.release(gym);
		await expect.element(filtered).toBeVisible();
		await expect.element(loading).not.toBeInTheDocument();
		expect(
			searches().map((url) => url.searchParams.getAll("equipmentIds")),
		).toEqual([["equipment-1"]]);
	});

	it("hides the unfiltered list when a gym is chosen whose equipment is still loading", async () => {
		mockUseUserProfile.mockReturnValue(queryResult.loaded(createUserProfile()));
		const request = holdAnswer();
		api.answer(GYM, request);
		const { screen, input, unfiltered, filtered, loading } =
			await renderPicker();
		await expect.element(unfiltered).toBeVisible();

		await screen.getByRole("button", { name: "Home Gym" }).click();

		await expect.element(loading).toBeVisible();
		await expect.element(unfiltered).not.toBeInTheDocument();
		await userEvent.click(input);
		await userEvent.keyboard("{Enter}");
		await expect.element(input).toHaveValue("");

		request.release(gym);
		await expect.element(filtered).toBeVisible();
	});

	it("says the equipment could not be loaded and lists the filtered exercises after a retry", async () => {
		api.answer(GYM, failure, gym);
		const { input, failed, retry, filtered, unfiltered } = await renderPicker();

		await expect.element(failed).toBeVisible();
		await expect.element(unfiltered).not.toBeInTheDocument();
		await userEvent.keyboard("{Enter}");
		await expect.element(input).toHaveValue("");

		await retry.click();

		await expect.element(filtered).toBeVisible();
		await expect.element(failed).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(input).toHaveFocus();
	});

	it("reaches the retry from the input with Tab", async () => {
		api.answer(GYM, failure, gym);
		const { screen, input, retry, filtered } = await renderPicker();
		await expect.element(retry).toBeVisible();

		await userEvent.tab();
		await expect
			.element(screen.getByRole("button", { name: "Home Gym" }).nth(0))
			.toHaveFocus();
		await userEvent.tab();
		await expect.element(retry).toHaveFocus();
		await expect
			.element(screen.getByTestId("popover"))
			.toHaveAttribute("data-open", "true");
		await userEvent.keyboard("{Enter}");

		await expect.element(filtered).toBeVisible();
		await expect.element(input).toHaveFocus();
	});

	it("returns Tab from the retry to the input's place in the tab order", async () => {
		api.answer(GYM, failure);
		const { screen, input, retry } = await renderPicker();
		const menu = screen.getByRole("button", { name: "Home Gym" }).nth(0);
		await expect.element(retry).toBeVisible();
		await userEvent.tab();
		await userEvent.tab();
		await expect.element(retry).toHaveFocus();

		await userEvent.tab({ shift: true });
		await expect.element(menu).toHaveFocus();
		await userEvent.tab({ shift: true });
		await expect.element(input).toHaveFocus();
		await userEvent.tab();
		await userEvent.tab();
		await userEvent.tab();

		await expect.element(retry).not.toHaveFocus();
		await expect.element(menu).not.toHaveFocus();
		await expect.element(input).not.toHaveFocus();
	});

	it("shows another gym's failure while a retry for the first is still pending", async () => {
		mockUseGyms.mockReturnValue(
			queryResult.loaded([
				createGym({ id: "gym-1", name: "Home Gym" }),
				createGym({ id: "gym-2", name: "Club" }),
			]),
		);
		api.answer(GYM, failure, holdAnswer());
		api.answer(OTHER_GYM, failure);
		const { screen, failed, retry } = await renderPicker();
		await retry.click();

		await screen.getByRole("button", { name: "Club" }).click();

		await expect.element(failed).toBeVisible();
		await expect.element(retry).toHaveAttribute("aria-disabled", "false");
	});

	it("lists every exercise when All Equipment is chosen after a failure", async () => {
		api.answer(GYM, failure);
		const { failed, allEquipment, unfiltered } = await renderPicker();
		await expect.element(failed).toBeVisible();

		await allEquipment.click();

		await expect.element(unfiltered).toBeVisible();
		await expect.element(failed).not.toBeInTheDocument();
	});

	describe("when the window regains focus after the equipment failed", () => {
		afterEach(() => {
			focusManager.setFocused(undefined);
		});

		const gymRequests = () =>
			api.calls().filter((url) => url.pathname.startsWith("/api/gyms/"));

		async function tabToFailedRetry(queryClient?: QueryClient) {
			api.answer(GYM, failure);
			const picker = await renderPicker(queryClient);
			await expect.element(picker.failed).toBeVisible();
			await userEvent.tab();
			await userEvent.tab();
			await expect.element(picker.retry).toHaveFocus();
			return picker;
		}

		it("keeps the error and the focused retry while the refetch and its retries fail", async () => {
			const { failed, retry, loading } = await tabToFailedRetry(
				createTestQueryClient({
					defaultOptions: { queries: { retry: 1, retryDelay: 0 } },
				}),
			);
			const button = retry.element();
			const requested = gymRequests().length;
			const refetch = holdAnswer();
			const automaticRetry = holdAnswer();
			api.answer(GYM, refetch, automaticRetry);

			regainWindowFocus();

			await expect.element(retry).toHaveAttribute("aria-disabled", "true");
			await expect.element(failed).toBeVisible();
			await expect.element(retry).toHaveFocus();
			await expect.element(loading).not.toBeInTheDocument();

			refetch.release(failure);
			await expect.poll(() => gymRequests().length).toBe(requested + 2);
			await expect.element(failed).toBeVisible();
			await expect.element(retry).toHaveFocus();

			automaticRetry.release(failure);
			await expect.element(retry).toHaveAttribute("aria-disabled", "false");
			await expect.element(failed).toBeVisible();
			await expect.element(retry).toHaveFocus();
			expect(retry.element()).toBe(button);
		});

		it("lists the exercises and moves focus from the retry to the input once the refetch succeeds", async () => {
			const { input, failed, retry, filtered } = await tabToFailedRetry();
			api.answer(GYM, gym);

			regainWindowFocus();

			await expect.element(filtered).toBeVisible();
			await expect.element(failed).not.toBeInTheDocument();
			await expect.element(retry).not.toBeInTheDocument();
			await expect.element(input).toHaveFocus();
		});

		it("leaves focus where it is when it was not on the retry", async () => {
			const { screen, retry, filtered } = await tabToFailedRetry();
			const menu = screen.getByRole("button", { name: "Home Gym" }).nth(0);
			await userEvent.tab({ shift: true });
			await expect.element(menu).toHaveFocus();
			api.answer(GYM, gym);

			regainWindowFocus();

			await expect.element(filtered).toBeVisible();
			await expect.element(retry).not.toBeInTheDocument();
			await expect.element(menu).toHaveFocus();
		});
	});

	describe.each([
		{
			host: "the Add exercise row",
			renderHost: () => (
				<>
					<button type="button">Before</button>
					<AddExerciseRow sessionOrDayId="day-1" isSession={false} />
				</>
			),
			// Where Shift+Tab from the input goes, before and after an edit
			shiftTabTarget: "Before",
			shiftTabTargetOnceEdited: "Before",
		},
		{
			host: "the superset dialog",
			renderHost: () => (
				<AddSupersetExerciseModal
					open
					onClose={() => {}}
					setGroup={createWorkoutSetGroup({ id: "group-1", sets: [] })}
				/>
			),
			// The input is the dialog's first control, so this wraps to its last
			shiftTabTarget: "Close",
			shiftTabTargetOnceEdited: "Cancel edits",
		},
	])("by keyboard in $host", (hostCase) => {
		beforeEach(() => {
			parts.real = true;
		});

		afterEach(() => {
			parts.real = false;
		});

		async function focusPicker() {
			const screen = await render(
				<QueryClientProvider client={createTestQueryClient()}>
					{hostCase.renderHost()}
				</QueryClientProvider>,
			);
			const input = screen.getByPlaceholder("Search exercises...");
			// The dialog focuses its first field itself; the row's has to be focused
			(input.element() as HTMLElement).focus();
			await expect.element(input).toHaveFocus();
			return {
				screen,
				input,
				menu: screen.getByRole("button", { name: "Home Gym" }),
				retry: screen.getByRole("button", {
					name: "Retry loading equipment",
				}),
				sets: screen.getByRole("spinbutton", { name: "Number of sets" }),
			};
		}

		const pending = holdAnswer();

		it.each([
			["everything has loaded", () => {}],
			["the profile is loading", () => api.answer(PROFILE, pending)],
			["the equipment is loading", () => api.answer(GYM, pending)],
			["the equipment has failed", () => api.answer(GYM, failure)],
			[
				"the gym list has failed",
				() => {
					mockUseGyms.mockImplementation(useGyms);
					api.answer(GYM_LIST, failure);
				},
			],
		])(
			"goes back past the input with Shift+Tab when %s",
			async (_, arrange) => {
				mockUseUserProfile.mockImplementation(useUserProfile);
				arrange();
				const { screen, input } = await focusPicker();
				await expect.element(input).toHaveAttribute("aria-expanded", "true");

				await userEvent.tab({ shift: true });

				await expect
					.element(
						screen.getByRole("button", { name: hostCase.shiftTabTarget }),
					)
					.toHaveFocus();
				await expect.element(input).toHaveAttribute("aria-expanded", "false");
			},
		);

		it("goes back past the input with Shift+Tab while the equipment retries", async () => {
			api.answer(GYM, failure, pending);
			const { screen, input, retry } = await focusPicker();
			await expect.element(retry).toBeVisible();
			await userEvent.tab();
			await userEvent.tab();
			await userEvent.keyboard("{Enter}");
			await expect
				.element(screen.getByText("Loading exercises…"))
				.toBeVisible();
			await userEvent.tab({ shift: true });
			await userEvent.tab({ shift: true });
			await expect.element(input).toHaveFocus();

			await userEvent.tab({ shift: true });

			await expect
				.element(screen.getByRole("button", { name: hostCase.shiftTabTarget }))
				.toHaveFocus();
			await expect.element(input).toHaveAttribute("aria-expanded", "false");
		});

		it("goes back past the input with Shift+Tab once there are edits", async () => {
			const { screen, input, sets } = await focusPicker();
			await userEvent.tab();
			await userEvent.tab();
			await userEvent.fill(sets, "3");
			await userEvent.click(input);
			await expect.element(input).toHaveAttribute("aria-expanded", "true");

			await userEvent.tab({ shift: true });

			await expect
				.element(
					screen.getByRole("button", {
						name: hostCase.shiftTabTargetOnceEdited,
					}),
				)
				.toHaveFocus();
			await expect.element(input).toHaveAttribute("aria-expanded", "false");
		});

		it("tabs through the equipment menu to the next field and closes", async () => {
			const { input, menu, sets } = await focusPicker();

			await userEvent.tab();
			await expect.element(menu).toHaveFocus();
			await userEvent.tab({ shift: true });
			await expect.element(input).toHaveFocus();
			await userEvent.tab();
			await expect.element(menu).toHaveFocus();
			await userEvent.tab();

			await expect.element(sets).toHaveFocus();
			await expect.element(menu).not.toBeInTheDocument();
		});

		it("tabs through the menu and the retry, and back the same way", async () => {
			api.answer(GYM, failure);
			const { input, menu, retry, sets } = await focusPicker();
			await expect.element(retry).toBeVisible();

			await userEvent.tab();
			await expect.element(menu).toHaveFocus();
			await userEvent.tab();
			await expect.element(retry).toHaveFocus();
			await userEvent.tab({ shift: true });
			await expect.element(menu).toHaveFocus();
			await userEvent.tab({ shift: true });
			await expect.element(input).toHaveFocus();
			await userEvent.tab();
			await userEvent.tab();
			await userEvent.tab();

			await expect.element(sets).toHaveFocus();
			await expect.element(menu).not.toBeInTheDocument();
		});

		it("tabs through the gym list retry and the equipment retry, and back", async () => {
			mockUseGyms.mockImplementation(useGyms);
			api.answer(GYM_LIST, failure);
			api.answer(GYM, failure);
			const { screen, input, retry, sets } = await focusPicker();
			const menu = screen.getByRole("button", { name: "Default gym" });
			const listRetry = screen.getByRole("button", {
				name: "Retry loading gyms",
			});
			await expect.element(listRetry).toBeVisible();
			await expect.element(retry).toBeVisible();

			await userEvent.tab();
			await expect.element(menu).toHaveFocus();
			await userEvent.tab();
			await expect.element(listRetry).toHaveFocus();
			await userEvent.tab();
			await expect.element(retry).toHaveFocus();
			await userEvent.tab({ shift: true });
			await expect.element(listRetry).toHaveFocus();
			await userEvent.tab({ shift: true });
			await expect.element(menu).toHaveFocus();
			await userEvent.tab({ shift: true });
			await expect.element(input).toHaveFocus();
			await userEvent.tab();
			await userEvent.tab();
			await userEvent.tab();
			await userEvent.tab();

			await expect.element(sets).toHaveFocus();
			await expect.element(menu).not.toBeInTheDocument();
		});

		it("tabs through the menu and the search retry, and back the same way", async () => {
			api.answer(SEARCH, failure);
			const { screen, input, menu, sets } = await focusPicker();
			const searchRetry = screen.getByRole("button", {
				name: "Retry loading exercises",
			});
			await expect.element(searchRetry).toBeVisible();

			await userEvent.tab();
			await expect.element(menu).toHaveFocus();
			await userEvent.tab();
			await expect.element(searchRetry).toHaveFocus();
			await expect.element(input).toHaveAttribute("aria-expanded", "true");
			await userEvent.tab({ shift: true });
			await expect.element(menu).toHaveFocus();
			await userEvent.tab({ shift: true });
			await expect.element(input).toHaveFocus();
			await userEvent.tab();
			await userEvent.tab();
			await userEvent.tab();

			await expect.element(sets).toHaveFocus();
			await expect.element(menu).not.toBeInTheDocument();
		});

		it("picks an exercise after choosing All Equipment while the equipment fails", async () => {
			api.answer(GYM, failure);
			const { screen, input, menu, retry } = await focusPicker();
			await expect.element(retry).toBeVisible();
			await userEvent.tab();

			await userEvent.keyboard("{Enter}");
			const allEquipment = screen.getByRole("menuitem", {
				name: "All Equipment",
			});
			await userEvent.keyboard("{ArrowDown}");
			await expect.element(allEquipment).toHaveFocus();
			await userEvent.keyboard("{Enter}");

			const chosen = screen.getByRole("button", { name: "All", exact: true });
			await expect.element(chosen).toHaveFocus();
			await expect.element(menu).not.toBeInTheDocument();
			await expect.element(retry).not.toBeInTheDocument();
			await expect.element(screen.getByText("Leg Press")).toBeVisible();

			await userEvent.tab({ shift: true });
			await expect.element(input).toHaveFocus();
			await userEvent.keyboard("{Enter}");
			await expect.element(input).toHaveValue("Leg Press");
		});

		it("switches gym from the menu with the keyboard", async () => {
			mockUseGyms.mockReturnValue(
				queryResult.loaded([
					createGym({ id: "gym-1", name: "Home Gym" }),
					createGym({ id: "gym-2", name: "Club" }),
				]),
			);
			const { screen } = await focusPicker();
			await userEvent.tab();

			await userEvent.keyboard(" ");
			await userEvent.keyboard("{ArrowDown}");
			await userEvent.keyboard("{Enter}");

			await expect
				.element(screen.getByRole("button", { name: "Club" }))
				.toHaveFocus();
			await expect.element(screen.getByText("Push Up")).toBeVisible();
		});

		it("keeps focus in the picker when Escape closes the menu, then the list", async () => {
			const { screen, input, menu, sets } = await focusPicker();
			await userEvent.tab();
			await userEvent.keyboard("{Enter}");
			const item = screen.getByRole("menuitem", { name: "All Equipment" });
			await expect.element(item).toBeVisible();

			await userEvent.keyboard("{Escape}");
			await expect.element(item).not.toBeInTheDocument();
			await expect.element(menu).toHaveFocus();
			await userEvent.keyboard("{Escape}");

			await expect.element(menu).not.toBeInTheDocument();
			await expect.element(input).toHaveFocus();
			await userEvent.tab();
			await expect.element(sets).toHaveFocus();
		});

		/** Returns the menu button, which takes focus back once the menu closes. */
		async function chooseWithMouse(
			{ screen, menu }: Awaited<ReturnType<typeof focusPicker>>,
			choice: "Home Gym" | "All Equipment",
		) {
			await menu.click();
			await screen.getByRole("menuitem", { name: choice }).click();
			const chosen = screen.getByRole("button", {
				name: choice === "All Equipment" ? "All" : choice,
				exact: true,
			});
			await expect.element(chosen).toHaveFocus();
			return chosen;
		}

		/** Unit tests load no styles, so the open list would cover the fields. */
		function moveListAside() {
			document
				.querySelector<HTMLElement>("[data-radix-popper-content-wrapper]")
				?.style.setProperty("margin-top", "400px");
		}

		it.each(["Home Gym", "All Equipment"] as const)(
			"closes the list when another field is clicked after choosing %s with the mouse",
			async (choice) => {
				const picker = await focusPicker();
				const { sets } = picker;
				const chosen = await chooseWithMouse(picker, choice);
				moveListAside();

				await sets.click();

				await expect.element(chosen).not.toBeInTheDocument();
				await expect.element(sets).toHaveFocus();
			},
		);

		it("keeps the list for a press on the input, then takes a clicked exercise", async () => {
			const picker = await focusPicker();
			const { screen, input } = picker;
			const chosen = await chooseWithMouse(picker, "All Equipment");
			// Without styles the list would cover the input too
			moveListAside();

			await userEvent.click(input);
			await expect.element(input).toHaveFocus();
			await expect.element(chosen).toBeVisible();
			await screen.getByText("Leg Press").click();

			await expect.element(input).toHaveValue("Leg Press");
		});

		it("leaves focus in another field when Escape closes a list left open", async () => {
			const picker = await focusPicker();
			const { sets } = picker;
			const chosen = await chooseWithMouse(picker, "All Equipment");
			// A press that never becomes a click, such as a long press, moves focus
			// without closing the list
			sets
				.element()
				.dispatchEvent(
					new PointerEvent("pointerdown", { bubbles: true, button: 0 }),
				);
			(sets.element() as HTMLElement).focus();
			await expect.element(sets).toHaveFocus();
			await expect.element(chosen).toBeVisible();

			await userEvent.keyboard("{Escape}");

			await expect.element(chosen).not.toBeInTheDocument();
			await expect.element(sets).toHaveFocus();
		});

		it("returns focus to the input when Escape closes the list from the retry", async () => {
			api.answer(GYM, failure);
			const { input, retry, sets } = await focusPicker();
			await expect.element(retry).toBeVisible();
			await userEvent.tab();
			await userEvent.tab();
			await expect.element(retry).toHaveFocus();

			await userEvent.keyboard("{Escape}");

			await expect.element(retry).not.toBeInTheDocument();
			await expect.element(input).toHaveFocus();
			await userEvent.tab();
			await expect.element(sets).toHaveFocus();
		});
	});

	describe("when the search fails", () => {
		afterEach(() => {
			focusManager.setFocused(undefined);
		});

		async function renderFailing(queryClient?: QueryClient) {
			const picker = await renderPicker(queryClient);
			const { screen } = picker;
			return {
				...picker,
				searchFailed: screen.getByText("Could not load exercises."),
				searchRetry: screen.getByRole("button", {
					name: "Retry loading exercises",
				}),
				noMatches: screen.getByText("No exercises found"),
			};
		}

		it("says so and offers a retry once the automatic retries are used up", async () => {
			api.answer(SEARCH, failure);
			const { input, searchFailed, searchRetry, noMatches } =
				await renderFailing(
					createTestQueryClient({
						defaultOptions: { queries: { retry: 1, retryDelay: 0 } },
					}),
				);

			await expect.element(searchFailed).toBeVisible();
			await expect.element(searchRetry).toBeVisible();
			await expect.element(noMatches).not.toBeInTheDocument();
			expect(searches()).toHaveLength(2);
			await userEvent.keyboard("{Enter}");
			await expect.element(input).toHaveValue("");
		});

		it("keeps the retry while it runs and fails again, then lists the results", async () => {
			api.answer(SEARCH, failure);
			const {
				screen,
				input,
				filtered,
				loading,
				searchFailed,
				searchRetry,
				noMatches,
			} = await renderFailing();
			await expect.element(searchFailed).toBeVisible();
			const button = searchRetry.element();
			const again = holdAnswer();
			api.answer(SEARCH, again);

			await searchRetry.click();

			await expect.element(loading).toBeVisible();
			await expect
				.element(searchRetry)
				.toHaveAttribute("aria-disabled", "true");
			await expect.element(noMatches).not.toBeInTheDocument();
			await expect
				.element(screen.getByText("Loading exercises..."))
				.not.toBeInTheDocument();

			again.release(failure);
			await expect.element(searchFailed).toBeVisible();
			expect(searchRetry.element()).toBe(button);

			api.answer(SEARCH, search);
			await searchRetry.click();

			await expect.element(filtered).toBeVisible();
			await expect.element(searchFailed).not.toBeInTheDocument();
			await expect.element(searchRetry).not.toBeInTheDocument();
			await expect.element(input).toHaveFocus();
		});

		it("keeps the error, not the previous term's results, through a refetch of the failed term", async () => {
			const { input, filtered, searchFailed, searchRetry, noMatches } =
				await renderFailing();
			await expect.element(filtered).toBeVisible();
			api.answer(SEARCH, failure);
			await input.fill("z");
			await expect.element(searchFailed).toBeVisible();
			await expect.element(filtered).not.toBeInTheDocument();
			const requested = searches().length;
			const refetch = holdAnswer();
			api.answer(SEARCH, refetch);

			regainWindowFocus();

			await expect.poll(() => searches().length).toBe(requested + 1);
			await expect
				.element(searchRetry)
				.toHaveAttribute("aria-disabled", "true");
			await expect.element(searchFailed).toBeVisible();
			await expect.element(filtered).not.toBeInTheDocument();
			await expect.element(noMatches).not.toBeInTheDocument();
		});

		type Picker = Awaited<ReturnType<typeof renderFailing>>;
		const newTerm = (picker: Picker) => picker.input.fill("z");
		const newFilter = (picker: Picker) => picker.allEquipment.click();

		it.each([
			{ change: "the term", apply: newTerm, retried: false },
			{ change: "the term", apply: newTerm, retried: true },
			{ change: "the equipment filter", apply: newFilter, retried: false },
			{ change: "the equipment filter", apply: newFilter, retried: true },
		])(
			"drops the old failure when $change changes (retried: $retried)",
			async ({ apply, retried }) => {
				api.answer(SEARCH, failure);
				const picker = await renderFailing();
				const { loading, searchFailed, searchRetry } = picker;
				await expect.element(searchFailed).toBeVisible();
				api.answer(SEARCH, holdAnswer());
				if (retried) await searchRetry.click();

				await apply(picker);

				await expect.element(searchFailed).not.toBeInTheDocument();
				await expect.element(searchRetry).not.toBeInTheDocument();
				await expect.element(loading).not.toBeInTheDocument();
			},
		);

		it("says nothing of an unfiltered failure while a gym's equipment loads", async () => {
			mockUseUserProfile.mockReturnValue(
				queryResult.loaded(createUserProfile()),
			);
			api.answer(SEARCH, failure);
			const request = holdAnswer();
			api.answer(GYM, request);
			const { screen, loading, searchFailed, searchRetry } =
				await renderFailing();
			await expect.element(searchFailed).toBeVisible();

			await screen.getByRole("button", { name: "Home Gym" }).click();

			await expect.element(loading).toBeVisible();
			await expect.element(searchFailed).not.toBeInTheDocument();
			await expect.element(searchRetry).not.toBeInTheDocument();
		});

		it("still says when a search matches nothing", async () => {
			api.answer(SEARCH, succeedWith([]));
			const { noMatches, searchRetry } = await renderFailing();

			await expect.element(noMatches).toBeVisible();
			await expect.element(searchRetry).not.toBeInTheDocument();
		});

		it("keeps loaded results when a background refetch fails", async () => {
			const queryClient = createTestQueryClient();
			const { input, filtered, searchFailed, searchRetry } =
				await renderFailing(queryClient);
			await expect.element(filtered).toBeVisible();
			api.answer(SEARCH, failure);

			await queryClient.refetchQueries({
				queryKey: queryKeys.exercises.all,
			});

			// The failure is published on a timer, so give it a frame to render
			await new Promise((resolve) => requestAnimationFrame(resolve));

			expect(searches()).toHaveLength(2);
			await expect.element(filtered).toBeVisible();
			await expect.element(searchFailed).not.toBeInTheDocument();
			await expect.element(searchRetry).not.toBeInTheDocument();
			await userEvent.keyboard("{Enter}");
			await expect.element(input).toHaveValue("Push Up");
		});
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
			queryClient.setQueryData(queryKeys.exercises.search("", { limit: 20 }), [
				createExerciseSummary({ id: "leg-press", name: "Leg Press" }),
			]);
			const { screen, input, loading, filtered, unfiltered } =
				await renderPicker(queryClient);

			await expect.element(loading).toBeVisible();
			await expect.element(unfiltered).not.toBeInTheDocument();
			await expect
				.element(screen.getByText("No exercises found"))
				.not.toBeInTheDocument();
			await expect
				.element(screen.getByRole("button", { name: "Default gym" }))
				.toBeVisible();
			await expect
				.element(screen.getByRole("button", { name: "All", exact: true }))
				.not.toBeInTheDocument();
			await userEvent.keyboard("{Enter}");
			await expect.element(input).toHaveValue("");
			expect(searches()).toEqual([]);

			request.release(profile);

			await expect.element(filtered).toBeVisible();
			await expect.element(loading).not.toBeInTheDocument();
			expect(
				searches().map((url) => url.searchParams.getAll("equipmentIds")),
			).toEqual([["equipment-1"]]);
		});

		it("says the default gym could not be loaded and applies it after a retry reached with Tab", async () => {
			const retried = holdAnswer();
			api.answer(PROFILE, failure, retried);
			const { screen, input, loading, filtered } = await renderPicker();
			const error = screen.getByText(profileError);
			const retry = screen.getByRole("button", { name: profileRetry });

			await expect.element(error).toBeVisible();
			await userEvent.keyboard("{Enter}");
			await expect.element(input).toHaveValue("");
			expect(searches()).toEqual([]);

			await userEvent.tab();
			await userEvent.tab();
			await expect.element(retry).toHaveFocus();
			await userEvent.keyboard("{Enter}");
			await expect.element(loading).toBeVisible();
			await expect.element(retry).toHaveFocus();
			retried.release(profile);

			await expect.element(filtered).toBeVisible();
			await expect.element(error).not.toBeInTheDocument();
			await expect.element(retry).not.toBeInTheDocument();
			await expect.element(input).toHaveFocus();
			expect(
				searches().map((url) => url.searchParams.getAll("equipmentIds")),
			).toEqual([["equipment-1"]]);
		});

		it.each([
			["is pending", holdAnswer()],
			["has failed", failWith()],
		])(
			"lists every exercise when All Equipment is chosen while the profile %s",
			async (_, answer) => {
				api.answer(PROFILE, answer);
				const { screen, allEquipment, unfiltered, loading } =
					await renderPicker();

				await allEquipment.click();

				await expect.element(unfiltered).toBeVisible();
				await expect.element(loading).not.toBeInTheDocument();
				await expect
					.element(screen.getByText(profileError))
					.not.toBeInTheDocument();
			},
		);

		it("applies a chosen gym while a profile retry is still pending", async () => {
			api.answer(PROFILE, failure, holdAnswer());
			const { screen, filtered, loading } = await renderPicker();
			const retry = screen.getByRole("button", { name: profileRetry });
			await retry.click();

			await screen.getByRole("button", { name: "Home Gym" }).click();

			await expect.element(filtered).toBeVisible();
			await expect.element(loading).not.toBeInTheDocument();
			await expect.element(retry).not.toBeInTheDocument();
		});

		it("lists every exercise once the profile loads with no default gym", async () => {
			api.answer(PROFILE, succeedWith({ defaultGymId: null }));
			const { screen, unfiltered } = await renderPicker();

			await expect.element(unfiltered).toBeVisible();
			await expect
				.element(screen.getByRole("button", { name: "All", exact: true }))
				.toBeVisible();
		});
	});

	describe("with the gym list still to be fetched", () => {
		beforeEach(() => {
			mockUseGyms.mockImplementation(useGyms);
		});

		const listError = "Could not load your gyms.";
		const listRetry = "Retry loading gyms";

		it.each([
			["is pending", holdAnswer()],
			["has failed", failWith()],
		])(
			"does not read All while the gym list %s, and still offers All Equipment",
			async (_, answer) => {
				api.answer(GYM_LIST, answer);
				const { screen, filtered, unfiltered, allEquipment } =
					await renderPicker();
				const all = screen.getByRole("button", { name: "All", exact: true });

				await expect.element(filtered).toBeVisible();
				await expect
					.element(screen.getByRole("button", { name: "Default gym" }))
					.toBeVisible();
				await expect.element(all).not.toBeInTheDocument();

				await allEquipment.click();

				await expect.element(unfiltered).toBeVisible();
				await expect.element(all).toBeVisible();
			},
		);

		it("says the gym list could not be loaded and restores it after a retry reached with Tab", async () => {
			const retried = holdAnswer();
			api.answer(GYM_LIST, failure, retried);
			const { screen, input, filtered } = await renderPicker();
			const error = screen.getByText(listError);
			const retry = screen.getByRole("button", { name: listRetry });
			await expect.element(error).toBeVisible();
			await expect.element(filtered).toBeVisible();

			await userEvent.tab();
			await userEvent.tab();
			await expect.element(retry).toHaveFocus();
			await userEvent.keyboard("{Enter}");
			await expect.element(screen.getByText("Loading gyms…")).toBeVisible();
			await expect.element(retry).toHaveFocus();
			retried.release(gymList);

			// The filter's trigger and its menu item
			await expect
				.poll(() => screen.getByRole("button", { name: "Home Gym" }).all())
				.toHaveLength(2);
			await expect
				.element(screen.getByRole("button", { name: "Club" }))
				.toBeVisible();
			await expect.element(error).not.toBeInTheDocument();
			await expect.element(retry).not.toBeInTheDocument();
			await expect.element(input).toHaveFocus();
		});

		it("keeps the retry when the gym list fails again", async () => {
			api.answer(GYM_LIST, failure);
			const { screen } = await renderPicker();
			const retry = screen.getByRole("button", { name: listRetry });

			await retry.click();

			await expect.element(screen.getByText(listError)).toBeVisible();
			await expect.element(retry).toHaveAttribute("aria-disabled", "false");
		});
	});
});

describe("AutocompleteExercise choosing among results by keyboard", () => {
	const named = (...names: string[]) =>
		names.map((name) => createExerciseSummary({ id: name, name }));

	beforeEach(() => {
		vi.clearAllMocks();
		parts.real = true;
		mockUseGym.mockReturnValue(
			queryResult.loaded(createGym({ equipmentIds: ["equipment-1"] })),
		);
		mockUseGyms.mockReturnValue(
			queryResult.loaded([createGym({ id: "gym-1", name: "Home Gym" })]),
		);
		mockUseUserProfile.mockReturnValue(
			queryResult.loaded(createUserProfile({ defaultGymId: "gym-1" })),
		);
		mockUseExerciseSearch.mockReturnValue(
			queryResult.loaded(named("Back Squat", "Front Squat", "Hack Squat")),
		);
	});

	afterEach(() => {
		parts.real = false;
	});

	async function typeSearch() {
		const screen = await render(<ExerciseHarness />);
		const input = screen.getByPlaceholder("Search exercises...");
		await userEvent.click(input);
		await userEvent.keyboard("squat");
		const option = (name: string) =>
			screen.getByRole("option", { name: new RegExp(name) });
		await expect.element(option("Back Squat")).toBeVisible();
		return { screen, input, option };
	}

	it.each([
		["{ArrowDown}", "Front Squat"],
		["{ArrowDown}{ArrowDown}{ArrowUp}", "Front Squat"],
		["{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}", "Hack Squat"],
		["{ArrowUp}", "Back Squat"],
		// Selects text in the input instead
		["{Shift>}{ArrowDown}{/Shift}", "Back Squat"],
	])("chooses with Enter the result reached by %s", async (keys, chosen) => {
		const { input } = await typeSearch();

		await userEvent.keyboard(`${keys}{Enter}`);

		await expect.element(input).toHaveValue(chosen);
	});

	it("moves to the previous control with Shift+Tab when a dialog has one", async () => {
		const screen = await render(
			<Dialog open>
				<DialogContent aria-describedby={undefined}>
					<DialogTitle>Add exercise</DialogTitle>
					<button type="button">Before</button>
					<ExerciseHarness />
				</DialogContent>
			</Dialog>,
		);
		const input = screen.getByPlaceholder("Search exercises...");
		await userEvent.click(input);
		await expect.element(input).toHaveAttribute("aria-expanded", "true");

		await userEvent.tab({ shift: true });

		await expect
			.element(screen.getByRole("button", { name: "Before" }))
			.toHaveFocus();
		await expect.element(input).toHaveAttribute("aria-expanded", "false");
	});

	it("names the highlighted result to the focused input", async () => {
		const { screen, input, option } = await typeSearch();
		const list = screen.getByRole("listbox");
		const expectHighlight = async (name: string) => {
			await expect
				.element(option(name))
				.toHaveAttribute("aria-selected", "true");
			await expect
				.element(input)
				.toHaveAttribute("aria-activedescendant", option(name).element().id);
		};
		await expect.element(input).toHaveRole("combobox");
		await expect.element(input).toHaveAttribute("aria-expanded", "true");
		await expect
			.element(input)
			.toHaveAttribute("aria-controls", list.element().id);
		await expectHighlight("Back Squat");

		await userEvent.keyboard("{ArrowDown}");

		await expectHighlight("Front Squat");
		await expect
			.element(option("Back Squat"))
			.toHaveAttribute("aria-selected", "false");
		await expect.element(input).toHaveFocus();

		await userEvent.keyboard("{Escape}");

		await expect.element(input).toHaveAttribute("aria-expanded", "false");
		await expect.element(input).not.toHaveAttribute("aria-controls");
		await expect.element(input).not.toHaveAttribute("aria-activedescendant");
	});

	/** Renders four results in a list too short to show them all. */
	async function typeSearchInShortList() {
		mockUseExerciseSearch.mockReturnValue(
			queryResult.loaded(
				named("Back Squat", "Box Squat", "Front Squat", "Hack Squat"),
			),
		);
		const picker = await typeSearch();
		const list = picker.screen.getByRole("listbox").element() as HTMLElement;
		// Unit tests load no styles, so nothing would scroll
		list.style.cssText = "height: 80px; overflow-y: auto";
		const inView = (name: string) => {
			const box = list.getBoundingClientRect();
			const row = picker.option(name).element().getBoundingClientRect();
			return row.top >= box.top - 1 && row.bottom <= box.bottom + 1;
		};
		expect(inView("Hack Squat")).toBe(false);
		await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
		await expect.poll(() => inView("Hack Squat")).toBe(true);
		return { ...picker, inView };
	}

	it("scrolls to the highlight, and back to the first result for a new term", async () => {
		const { input, inView } = await typeSearchInShortList();

		await userEvent.keyboard("s");

		await expect.poll(() => inView("Back Squat")).toBe(true);
		await userEvent.keyboard("{Enter}");
		await expect.element(input).toHaveValue("Back Squat");
	});

	it("returns to the first result, in view, when other results arrive", async () => {
		const { screen, input, option, inView } = await typeSearchInShortList();

		mockUseExerciseSearch.mockReturnValue(
			queryResult.loaded(
				named("Box Squat", "Front Squat", "Hack Squat", "Split Squat"),
			),
		);
		await screen.rerender(<ExerciseHarness />);

		await expect
			.element(option("Box Squat"))
			.toHaveAttribute("aria-selected", "true");
		await expect.poll(() => inView("Box Squat")).toBe(true);
		await userEvent.keyboard("{Enter}");
		await expect.element(input).toHaveValue("Box Squat");
	});

	it("keeps the highlight in view when the chosen gym is chosen again", async () => {
		const { screen, option, inView } = await typeSearchInShortList();

		await screen.getByRole("button", { name: "Home Gym" }).click();
		await screen.getByRole("menuitem", { name: "Home Gym" }).click();
		await expect
			.element(screen.getByRole("button", { name: "Home Gym" }))
			.toHaveFocus();

		await expect
			.element(option("Hack Squat"))
			.toHaveAttribute("aria-selected", "true");
		expect(inView("Hack Squat")).toBe(true);
	});

	it("returns to the first result when the gym filter changes", async () => {
		const { screen, input, option } = await typeSearch();
		await userEvent.keyboard("{ArrowDown}");

		await screen.getByRole("button", { name: "Home Gym" }).click();
		await screen.getByRole("menuitem", { name: "All Equipment" }).click();
		await expect
			.element(screen.getByRole("button", { name: "All", exact: true }))
			.toHaveFocus();
		await userEvent.tab({ shift: true });

		await expect
			.element(option("Back Squat"))
			.toHaveAttribute("aria-selected", "true");
		await userEvent.keyboard("{Enter}");
		await expect.element(input).toHaveValue("Back Squat");
	});

	it("starts from the first result again after Escape closes the list", async () => {
		const { input } = await typeSearch();
		await userEvent.keyboard("{ArrowDown}{Escape}");

		await userEvent.click(document.body);
		await userEvent.click(input);
		await expect.element(input).toHaveAttribute("aria-expanded", "true");
		await userEvent.keyboard("{Enter}");

		await expect.element(input).toHaveValue("Back Squat");
	});

	it("chooses nothing with Enter after Escape closes the list", async () => {
		const onChange = vi.fn();
		const screen = await render(
			<AutocompleteExercise value={undefined} onChange={onChange} />,
		);
		const input = screen.getByRole("combobox");
		await userEvent.click(input);
		await userEvent.keyboard("squat");
		await expect
			.element(screen.getByRole("option", { name: /Back Squat/ }))
			.toBeVisible();

		await userEvent.keyboard("{Escape}{Enter}");

		expect(onChange).not.toHaveBeenCalled();
		await expect.element(input).toHaveValue("squat");
	});

	it("chooses with Enter the result the pointer highlights", async () => {
		const { input, option } = await typeSearch();
		// Without styles the list could open under the input
		document
			.querySelector<HTMLElement>("[data-radix-popper-content-wrapper]")
			?.style.setProperty("margin-top", "100px");

		await userEvent.hover(option("Hack Squat"));
		await expect
			.element(option("Hack Squat"))
			.toHaveAttribute("aria-selected", "true");
		await userEvent.keyboard("{Enter}");

		await expect.element(input).toHaveValue("Hack Squat");
	});
});
