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
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import {
	createExerciseDetail,
	createExerciseSummary,
	createGym,
	createWorkoutSet,
} from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { regainWindowFocus } from "@/test/window-focus";
import { ReplaceExerciseModal } from "./ReplaceExerciseModal";

const mockReplaceExercise = vi.fn();
const mockUseSimilarExercises = vi.fn();
const mockUseExercise = vi.fn();
const mockUseGym = vi.fn();
const mockUseGyms = vi.fn();
const mockUseUserProfile = vi.fn();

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
	useExercise: (...args: unknown[]) => mockUseExercise(...args),
	useGym: (...args: unknown[]) => mockUseGym(...args),
	useGyms: (...args: unknown[]) => mockUseGyms(...args),
	useReplaceExercise: () => ({
		mutateAsync: mockReplaceExercise,
	}),
	useSimilarExercises: (...args: unknown[]) => mockUseSimilarExercises(...args),
	useUserProfile: (...args: unknown[]) => mockUseUserProfile(...args),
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
		mockUseGym.mockReturnValue({
			data: { equipmentIds: ["equipment-1"] },
		});
		mockUseGyms.mockReturnValue({
			data: [{ id: "gym-1", name: "Home Gym" }],
		});
		mockUseUserProfile.mockReturnValue({
			data: { defaultGymId: "gym-1" },
		});
		mockReplaceExercise.mockResolvedValue(undefined);
		mockUseExercise.mockReturnValue({
			data: { id: "exercise-1", primaryMuscleIds: ["chest"] },
		});
		mockUseSimilarExercises.mockReturnValue({
			data: [
				{
					id: "exercise-2",
					name: "Incline Press",
					primaryMuscleIds: ["chest"],
					imageUrl: "/incline.jpg",
				},
				{
					id: "exercise-3",
					name: "Dumbbell Fly",
					primaryMuscleIds: ["chest"],
				},
			],
			isLoading: false,
		});
	});

	it("keeps Retry focused while loading and returns focus to search after recovery", async () => {
		const request = Promise.withResolvers<{ isSuccess: boolean }>();
		mockUseSimilarExercises.mockReturnValue({
			isError: true,
			refetch: () => request.promise,
		});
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
		mockUseSimilarExercises.mockReturnValue({
			data: [{ id: "exercise-2", name: "Dumbbell Press" }],
			isError: false,
		});
		request.resolve({ isSuccess: true });
		await screen.rerender(view());
		await expect
			.element(screen.getByRole("textbox", { name: "Search exercises" }))
			.toHaveFocus();
		await expect
			.element(screen.getByRole("button", { name: "Dumbbell Press" }))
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
		mockUseUserProfile.mockReturnValue({ data: { defaultGymId: undefined } });
		mockUseGyms.mockReturnValue({ data: [] });
		mockUseGym.mockReturnValue({ data: undefined });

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

		mockUseSimilarExercises.mockReturnValue({
			data: [
				{
					id: "exercise-2",
					name: "Incline Press",
					primaryMuscleIds: ["chest"],
					imageUrl: "/incline-v2.jpg",
				},
			],
			isLoading: false,
		});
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
	const fetchMock = vi.fn<(input: string) => Promise<Response>>();
	/** Responses still to be given, per endpoint. The last one repeats. */
	let detailResponses: (() => Promise<Response>)[];
	let similarResponses: (() => Promise<Response>)[];
	let gymResponses: (() => Promise<Response>)[];
	let profileResponses: (() => Promise<Response>)[];

	const json = (body: unknown) => async () => createJsonSuccessResponse(body);
	const failure = (status: number) => async () =>
		createJsonErrorResponse("Failed", { status });
	const detailWith = (primaryMuscleIds: string[]) =>
		json(createExerciseDetail({ id: benchPress.id, primaryMuscleIds }));
	const detail = detailWith(["chest"]);
	const similar = json([
		createExerciseSummary({
			id: "exercise-2",
			name: "Incline Press",
			primaryMuscleIds: ["chest"],
		}),
	]);
	const gym = json(createGym({ equipmentIds: ["equipment-1"] }));
	const profile = json({ defaultGymId: "gym-1" });
	const requests = (path: string) =>
		fetchMock.mock.calls
			.map(([input]) => new URL(input, "http://openfit.test"))
			.filter((url) => url.pathname === path);

	beforeEach(() => {
		vi.clearAllMocks();
		mockGetMuscleGroupNames.mockImplementation((ids: string[] | undefined) =>
			(ids ?? []).map((id) => id.toUpperCase()),
		);
		mockUseExercise.mockImplementation(useExercise);
		mockUseSimilarExercises.mockImplementation(useSimilarExercises);
		mockUseGym.mockImplementation(useGym);
		mockUseGyms.mockReturnValue({
			data: [{ id: "gym-1", name: "Home Gym" }],
		});
		mockUseUserProfile.mockReturnValue({
			data: { defaultGymId: "gym-1" },
		});
		mockReplaceExercise.mockResolvedValue(undefined);
		detailResponses = [detail];
		similarResponses = [similar];
		gymResponses = [gym];
		profileResponses = [profile];
		fetchMock.mockImplementation(async (input) => {
			const queue = input.startsWith("/api/exercises/similar")
				? similarResponses
				: input.startsWith("/api/gyms/")
					? gymResponses
					: input === "/api/user-profile"
						? profileResponses
						: detailResponses;
			const respond = queue.length > 1 ? queue.shift() : queue[0];
			if (!respond) throw new Error(`Unexpected request: ${input}`);
			return respond();
		});
		vi.stubGlobal("fetch", fetchMock);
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
		const [url] = requests("/api/exercises/similar");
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
			const url = requests("/api/exercises/similar").at(-1);
			expect(url?.searchParams.get("q")).toBe("incline");
			expect(url?.searchParams.getAll("equipmentIds")).toEqual([]);
		});
	});

	it("shows a loading message while the muscles and then the list load", async () => {
		const muscles = Promise.withResolvers<Response>();
		const list = Promise.withResolvers<Response>();
		detailResponses = [() => muscles.promise];
		similarResponses = [() => list.promise];
		const { screen } = await renderModal();
		const loading = screen.getByText("Loading exercises…");

		await expect.element(loading).toBeVisible();
		muscles.resolve(await detail());
		await expect
			.element(screen.getByText("Showing exercises that target: CHEST"))
			.toBeVisible();
		await expect.element(loading).toBeVisible();
		list.resolve(await similar());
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
		detailResponses = [failure(status), detail];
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
		detailResponses = [failure(404), failure(500)];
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
			expect(requests("/api/exercises/bench-press")).toHaveLength(2),
		);
		await expect.element(retry).toHaveAttribute("aria-disabled", "false");
		await expect.element(error).toBeVisible();
	});

	it("offers a working retry when the list fails after the muscles were retried", async () => {
		detailResponses = [failure(500), detail];
		similarResponses = [failure(500), similar];
		const { screen } = await renderModal();
		const retry = screen.getByRole("button", {
			name: "Retry loading exercises",
		});

		await retry.click();
		await vi.waitFor(() =>
			expect(requests("/api/exercises/similar")).toHaveLength(1),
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
		detailResponses = [detailWith([])];
		const { screen } = await renderModal();

		await expect
			.element(screen.getByText("No similar exercises are available."))
			.toBeVisible();
		await expect
			.element(screen.getByText(/Showing exercises that target/))
			.not.toBeInTheDocument();
		expect(requests("/api/exercises/similar")).toHaveLength(0);
	});

	it("waits for the gym's equipment before listing exercises", async () => {
		const equipment = Promise.withResolvers<Response>();
		gymResponses = [() => equipment.promise];
		const { screen } = await renderModal();

		await expect
			.element(screen.getByText("Showing exercises that target: CHEST"))
			.toBeVisible();
		await expect.element(screen.getByText("Loading exercises…")).toBeVisible();
		expect(requests("/api/exercises/similar")).toHaveLength(0);

		equipment.resolve(await gym());

		await expect
			.element(screen.getByRole("button", { name: /Incline Press/ }))
			.toBeVisible();
		const [url] = requests("/api/exercises/similar");
		expect(url?.searchParams.getAll("equipmentIds")).toEqual(["equipment-1"]);
	});

	it("offers a working retry when the gym's equipment cannot be loaded", async () => {
		gymResponses = [failure(500), gym];
		const { screen } = await renderModal();

		await expect
			.element(screen.getByText("Could not load the gym's equipment."))
			.toBeVisible();
		expect(requests("/api/exercises/similar")).toHaveLength(0);
		await screen
			.getByRole("button", { name: "Retry loading equipment" })
			.click();

		await expect
			.element(screen.getByRole("button", { name: /Incline Press/ }))
			.toBeVisible();
		await expect
			.element(screen.getByRole("textbox", { name: "Search exercises" }))
			.toHaveFocus();
		const [url] = requests("/api/exercises/similar");
		expect(url?.searchParams.getAll("equipmentIds")).toEqual(["equipment-1"]);
	});

	it("lists all equipment when the gym cannot be loaded and All Equipment is chosen", async () => {
		gymResponses = [failure(500)];
		const { screen } = await renderModal();
		const gymError = screen.getByText("Could not load the gym's equipment.");
		await expect.element(gymError).toBeVisible();

		await screen.getByRole("button", { name: "All Equipment" }).click();

		await expect
			.element(screen.getByRole("button", { name: /Incline Press/ }))
			.toBeVisible();
		await expect.element(gymError).not.toBeInTheDocument();
		const [url] = requests("/api/exercises/similar");
		expect(url?.searchParams.getAll("equipmentIds")).toEqual([]);
	});

	it("stops waiting on a gym retry once All Equipment is chosen", async () => {
		const retried = Promise.withResolvers<Response>();
		gymResponses = [failure(500), () => retried.promise];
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
		respondWith: (respond: () => Promise<Response>) => void;
		success: () => Promise<Response>;
	}) {
		respondWith(failure(500));
		const { screen } = await renderModal();
		const error = screen.getByText(errorText);
		const retry = screen.getByRole("button", { name: retryName });
		await expect.element(error).toBeVisible();
		(retry.element() as HTMLElement).focus();
		const button = retry.element();

		for (const outcome of [failure(500), success]) {
			const refetch = Promise.withResolvers<Response>();
			respondWith(() => refetch.promise);
			regainWindowFocus();

			await expect.element(retry).toHaveAttribute("aria-disabled", "true");
			await expect.element(error).toBeVisible();
			await expect.element(retry).toHaveFocus();
			expect(retry.element()).toBe(button);
			refetch.resolve(await outcome());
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
			respondWith: (respond: () => Promise<Response>) => {
				detailResponses = [respond];
			},
			success: detail,
		},
		{
			what: "the gym's equipment",
			errorText: "Could not load the gym's equipment.",
			retryName: "Retry loading equipment",
			respondWith: (respond: () => Promise<Response>) => {
				gymResponses = [respond];
			},
			success: gym,
		},
		{
			what: "the similar list",
			errorText: "Could not load similar exercises.",
			retryName: "Retry loading exercises",
			respondWith: (respond: () => Promise<Response>) => {
				similarResponses = [respond];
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
		mockUseGyms.mockReturnValue({
			data: [
				{ id: "gym-1", name: "Home Gym" },
				{ id: "gym-2", name: "Club" },
			],
		});
		const retried = Promise.withResolvers<Response>();
		gymResponses = [failure(500), () => retried.promise, failure(500)];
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
		similarResponses = [failure(500)];
		await search.fill("zz");
		const retry = screen.getByRole("button", {
			name: "Retry loading exercises",
		});
		await expect.element(retry).toBeVisible();

		similarResponses = [() => new Promise<Response>(() => {})];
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

		expect(fetchMock).not.toHaveBeenCalled();
	});

	describe("with the profile still to be fetched", () => {
		beforeEach(() => {
			mockUseUserProfile.mockImplementation(useUserProfile);
		});

		const profileError = "Could not load your default gym.";
		const profileRetry = "Retry loading default gym";

		it("lists nothing, not even cached results, until the profile loads", async () => {
			const request = Promise.withResolvers<Response>();
			profileResponses = [() => request.promise];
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
			expect(requests("/api/exercises/similar")).toHaveLength(0);

			request.resolve(await profile());

			await expect
				.element(screen.getByRole("button", { name: /Incline Press/ }))
				.toBeVisible();
			await expect.element(loading).not.toBeInTheDocument();
			const [url] = requests("/api/exercises/similar");
			expect(url?.searchParams.getAll("equipmentIds")).toEqual(["equipment-1"]);
		});

		it("says the default gym could not be loaded and applies it after a retry", async () => {
			const retried = Promise.withResolvers<Response>();
			profileResponses = [failure(500), () => retried.promise];
			const { screen } = await renderModal();
			const error = screen.getByText(profileError);
			const retry = screen.getByRole("button", { name: profileRetry });

			await expect.element(error).toBeVisible();
			expect(requests("/api/exercises/similar")).toHaveLength(0);
			await retry.click();
			await expect
				.element(screen.getByText("Loading exercises…"))
				.toBeVisible();
			await expect.element(retry).toHaveFocus();
			retried.resolve(await profile());

			await expect
				.element(screen.getByRole("button", { name: /Incline Press/ }))
				.toBeVisible();
			await expect.element(error).not.toBeInTheDocument();
			await expect.element(retry).not.toBeInTheDocument();
			await expect
				.element(screen.getByRole("textbox", { name: "Search exercises" }))
				.toHaveFocus();
			const [url] = requests("/api/exercises/similar");
			expect(url?.searchParams.getAll("equipmentIds")).toEqual(["equipment-1"]);
		});

		it("keeps the focused retry while the profile is refetched on window focus, and recovers", async () => {
			const screen = await refetchOnWindowFocus({
				errorText: profileError,
				retryName: profileRetry,
				respondWith: (respond) => {
					profileResponses = [respond];
				},
				success: profile,
			});

			await expect
				.element(screen.getByRole("button", { name: /Incline Press/ }))
				.toBeVisible();
		});

		it("leaves focus on a retry that stays for the default gym once the muscles recover", async () => {
			detailResponses = [failure(500)];
			profileResponses = [failure(500)];
			const { screen } = await renderModal();
			const retry = screen.getByRole("button", { name: /^Retry loading/ });
			await expect.element(retry).toHaveTextContent("Retry loading exercises");
			await expect.poll(() => requests("/api/user-profile")).toHaveLength(1);
			(retry.element() as HTMLElement).focus();

			const profileRefetch = Promise.withResolvers<Response>();
			detailResponses = [detail];
			profileResponses = [() => profileRefetch.promise];
			regainWindowFocus();

			await expect
				.element(retry)
				.toHaveTextContent("Retry loading default gym");
			await expect.element(retry).toHaveFocus();

			profileRefetch.resolve(await profile());

			await expect.element(retry).not.toBeInTheDocument();
			await expect
				.element(screen.getByRole("textbox", { name: "Search exercises" }))
				.toHaveFocus();
		});

		it.each([
			["is pending", () => new Promise<Response>(() => {})],
			["has failed", failure(500)],
		])(
			"lists every exercise when All Equipment is chosen while the profile %s",
			async (_, respond) => {
				profileResponses = [respond];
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
				const [url] = requests("/api/exercises/similar");
				expect(url?.searchParams.getAll("equipmentIds")).toEqual([]);
			},
		);

		it("applies a chosen gym while a profile retry is still pending", async () => {
			profileResponses = [failure(500), () => new Promise<Response>(() => {})];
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
		const gymList = json([createGym({ id: "gym-1", name: "Home Gym" })]);
		let gymListResponses: (() => Promise<Response>)[];

		beforeEach(() => {
			mockUseGyms.mockImplementation(useGyms);
			gymListResponses = [gymList];
			const others = fetchMock.getMockImplementation();
			if (!others) throw new Error("The other endpoints are not stubbed");
			fetchMock.mockImplementation(async (input) => {
				if (input !== "/api/gyms") return others(input);
				const respond =
					gymListResponses.length > 1
						? gymListResponses.shift()
						: gymListResponses[0];
				if (!respond) throw new Error(`Unexpected request: ${input}`);
				return respond();
			});
		});

		it.each([
			["is pending", () => new Promise<Response>(() => {})],
			["has failed", failure(500)],
		])(
			"does not read All while the gym list %s, and still offers All Equipment",
			async (_, respond) => {
				gymListResponses = [respond];
				const { screen } = await renderModal();
				const all = screen.getByRole("button", { name: "All", exact: true });

				await expect
					.element(screen.getByRole("button", { name: /Incline Press/ }))
					.toBeVisible();
				await expect
					.element(screen.getByRole("button", { name: "Default gym" }))
					.toBeVisible();
				await expect.element(all).not.toBeInTheDocument();
				const [url] = requests("/api/exercises/similar");
				expect(url?.searchParams.getAll("equipmentIds")).toEqual([
					"equipment-1",
				]);

				await screen.getByRole("button", { name: "All Equipment" }).click();

				await expect.element(all).toBeVisible();
				await vi.waitFor(() => {
					const last = requests("/api/exercises/similar").at(-1);
					expect(last?.searchParams.getAll("equipmentIds")).toEqual([]);
				});
			},
		);

		it("keeps the focused retry while the gym list is refetched on window focus, and recovers", async () => {
			const screen = await refetchOnWindowFocus({
				errorText: listError,
				retryName: "Retry loading gyms",
				respondWith: (respond) => {
					gymListResponses = [respond];
				},
				success: gymList,
			});

			// The filter's trigger and its menu item
			await expect
				.poll(() => screen.getByRole("button", { name: "Home Gym" }).all())
				.toHaveLength(2);
		});

		it("says the gym list could not be loaded and restores it after a retry", async () => {
			const retried = Promise.withResolvers<Response>();
			gymListResponses = [failure(500), () => retried.promise];
			const { screen } = await renderModal();
			const error = screen.getByText(listError);
			const retry = screen.getByRole("button", {
				name: "Retry loading gyms",
			});
			await expect.element(error).toBeVisible();

			await retry.click();
			await expect.element(screen.getByText("Loading gyms…")).toBeVisible();
			await expect.element(retry).toHaveFocus();
			retried.resolve(await gymList());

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
