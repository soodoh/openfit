import "@/styles/globals.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactEventHandler } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { useExercises } from "@/hooks/queries/use-exercises";
import { useGym } from "@/hooks/queries/use-gyms";
import type { ExerciseSummary } from "@/lib/types";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import { createExerciseSummary, createGym } from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { getRouteComponent } from "@/test/route";
import ExercisesRoute from "./exercises";

const ExercisesPage = getRouteComponent(ExercisesRoute);

const hooks = vi.hoisted(() => ({
	auth: vi.fn(),
	exercises: vi.fn(),
	exercise: vi.fn(),
	history: vi.fn(),
	gyms: vi.fn(),
	gym: vi.fn(),
	profile: vi.fn(),
	inView: vi.fn(),
	fetchNextPage: vi.fn(),
	createExercise: vi.fn(),
	updateExercise: vi.fn(),
	deleteExercise: vi.fn(),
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

vi.mock("@/components/providers/AuthProvider", () => ({
	useAuth: () => hooks.auth(),
}));

vi.mock("@/hooks", () => ({
	useCategories: () => ({
		data: [
			{ id: "strength", name: "strength" },
			{ id: "stretching", name: "stretching" },
		],
	}),
	useEquipment: () => ({
		data: [
			{ id: "barbell", name: "barbell" },
			{ id: "dumbbell", name: "dumbbell" },
		],
	}),
	useMuscleGroups: () => ({
		data: [
			{ id: "chest", name: "chest" },
			{ id: "lats", name: "lats" },
		],
	}),
	useExercises: (...args: unknown[]) => hooks.exercises(...args),
	useExercise: (id: string | undefined) => hooks.exercise(id),
	useExerciseHistory: (...args: unknown[]) => hooks.history(...args),
	useGyms: (...args: unknown[]) => hooks.gyms(...args),
	useGym: (...args: unknown[]) => hooks.gym(...args),
	useUserProfile: (...args: unknown[]) => hooks.profile(...args),
	useInView: () => hooks.inView(),
	useCreateUserExercise: () => ({ mutateAsync: hooks.createExercise }),
	useUpdateUserExercise: () => ({ mutateAsync: hooks.updateExercise }),
	useDeleteUserExercise: () => ({
		mutateAsync: hooks.deleteExercise,
		isPending: false,
	}),
}));

const bench = createExerciseSummary({
	id: "bench",
	name: "Barbell Bench Press",
	categoryId: "strength",
	equipmentId: "barbell",
	level: "intermediate",
	primaryMuscleIds: ["chest"],
});
const press = createExerciseSummary({
	id: "press",
	name: "Landmine Press",
	categoryId: "strength",
	equipmentId: null,
	level: "beginner",
	primaryMuscleIds: ["chest"],
	createdByUserId: "user-1",
});

let catalog: ExerciseSummary[];

function listResult(items: ExerciseSummary[], overrides: object = {}) {
	return {
		data: { pages: [{ page: items }] },
		isLoading: false,
		fetchNextPage: hooks.fetchNextPage,
		hasNextPage: false,
		isFetchingNextPage: false,
		...overrides,
	};
}

async function renderPage({ signedIn = true, width = 1280 } = {}) {
	hooks.auth.mockReturnValue({ isAuthenticated: signedIn, isLoading: false });
	await page.viewport(width, 800);
	return render(
		<QueryClientProvider client={new QueryClient()}>
			<ExercisesPage />
		</QueryClientProvider>,
	);
}

function lastFilters() {
	return hooks.exercises.mock.lastCall?.[0];
}

describe("Exercises browser", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		catalog = [bench, press];
		hooks.exercises.mockImplementation(() => listResult(catalog));
		hooks.exercise.mockImplementation((id: string | undefined) => ({
			data: catalog.find((item) => item.id === id),
		}));
		hooks.history.mockReturnValue({
			data: undefined,
			isLoading: false,
			isError: false,
		});
		hooks.gyms.mockReturnValue({ data: [] });
		hooks.gym.mockReturnValue({ data: undefined });
		hooks.profile.mockReturnValue({ data: undefined });
		hooks.inView.mockReturnValue({ ref: vi.fn(), inView: false });
	});

	it("lists compact labeled rows with their muscle, equipment, level and Custom badge", async () => {
		await renderPage();
		const results = page.getByRole("list", { name: "Exercises" });
		const benchRow = results.getByRole("listitem").filter({
			hasText: "Barbell Bench Press",
		});
		await expect
			.element(benchRow.getByText("Chest · Barbell · Intermediate"))
			.toBeVisible();
		const pressRow = results.getByRole("listitem").filter({
			hasText: "Landmine Press",
		});
		await expect
			.element(pressRow.getByText("Chest · Bodyweight · Beginner"))
			.toBeVisible();
		await expect.element(pressRow.getByText("Custom")).toBeVisible();
		await expect.element(benchRow.getByText("Custom")).not.toBeInTheDocument();
	});

	it("opens Overview from the row and returns focus to it on Close", async () => {
		await renderPage();
		const open = page.getByRole("button", {
			name: "Barbell Bench Press",
			exact: true,
		});
		await userEvent.click(open);
		const dialog = page.getByRole("dialog", { name: "Barbell Bench Press" });
		await expect.element(dialog).toBeVisible();
		await expect
			.element(dialog.getByRole("tab", { name: "Overview" }))
			.toHaveAttribute("aria-selected", "true");
		await userEvent.click(
			dialog.getByRole("button", { name: "Close", exact: true }),
		);
		await expect.element(dialog).not.toBeInTheDocument();
		await expect.element(open).toHaveFocus();
	});

	it("gives signed-in users a separate History action that opens History directly", async () => {
		await renderPage();
		const history = page.getByRole("button", {
			name: "History for Barbell Bench Press",
		});
		await userEvent.click(history);
		const dialog = page.getByRole("dialog", { name: "Barbell Bench Press" });
		await expect
			.element(dialog.getByRole("tab", { name: "History" }))
			.toHaveAttribute("aria-selected", "true");
		expect(hooks.history).toHaveBeenLastCalledWith("bench", {
			enabled: true,
		});
		await userEvent.keyboard("{Escape}");
		await expect.element(dialog).not.toBeInTheDocument();
		await expect.element(history).toHaveFocus();
	});

	it("keeps the filters in a labeled rail on desktop and preserves search while removing them", async () => {
		await renderPage();
		await expect
			.element(page.getByRole("button", { name: "Filters" }))
			.not.toBeInTheDocument();
		const rail = page.getByRole("complementary", { name: "Filters" });
		const search = page.getByRole("searchbox", { name: "Search exercises" });
		await search.fill("press");

		await userEvent.click(rail.getByRole("combobox", { name: "Equipment" }));
		await userEvent.click(page.getByRole("option", { name: "Barbell" }));
		await userEvent.click(rail.getByRole("combobox", { name: "Level" }));
		await userEvent.click(page.getByRole("option", { name: "Beginner" }));
		await vi.waitFor(() => {
			expect(lastFilters()).toEqual({
				search: "press",
				equipmentId: "barbell",
				equipmentIds: undefined,
				level: "beginner",
				categoryId: undefined,
				primaryMuscleId: undefined,
			});
		});

		const applied = page.getByRole("group", { name: "Applied filters" });
		await userEvent.click(
			applied.getByRole("button", { name: "Remove Equipment filter: Barbell" }),
		);
		await expect
			.element(
				applied.getByRole("button", { name: "Remove Level filter: Beginner" }),
			)
			.toHaveFocus();
		await userEvent.click(
			applied.getByRole("button", { name: "Clear all filters" }),
		);
		await expect.element(applied).not.toBeInTheDocument();
		await expect.element(search).toHaveValue("press");
		await expect.element(search).toHaveFocus();
		expect(lastFilters()).toMatchObject({
			search: "press",
			equipmentId: undefined,
			level: undefined,
		});
	});

	it("uses a counted Filters sheet on phones with Clear all and Apply filters", async () => {
		await renderPage({ width: 390 });
		await expect
			.element(page.getByRole("complementary", { name: "Filters" }))
			.not.toBeInTheDocument();
		const search = page.getByRole("searchbox", { name: "Search exercises" });
		await search.fill("bench");
		const trigger = page.getByRole("button", { name: "Filters" });
		await userEvent.click(trigger);

		let sheet = page.getByRole("dialog", { name: "Filters" });
		await userEvent.click(sheet.getByRole("combobox", { name: "Muscle" }));
		await userEvent.click(page.getByRole("option", { name: "Chest" }));
		await userEvent.click(sheet.getByRole("combobox", { name: "Category" }));
		await userEvent.click(page.getByRole("option", { name: "Strength" }));
		// The draft only applies on Apply filters.
		expect(lastFilters()).toMatchObject({ primaryMuscleId: undefined });
		await userEvent.click(sheet.getByRole("button", { name: "Apply filters" }));
		await expect.element(sheet).not.toBeInTheDocument();
		const counted = page.getByRole("button", { name: "Filters, 2 applied" });
		await expect.element(counted).toHaveFocus();
		await expect.element(counted).toHaveTextContent("Filters2");
		expect(lastFilters()).toMatchObject({
			search: "bench",
			primaryMuscleId: "chest",
			categoryId: "strength",
		});

		await userEvent.click(counted);
		sheet = page.getByRole("dialog", { name: "Filters" });
		await expect
			.element(sheet.getByRole("combobox", { name: "Muscle" }))
			.toHaveTextContent("Chest");
		await userEvent.click(sheet.getByRole("button", { name: "Clear all" }));
		await expect
			.element(sheet.getByRole("combobox", { name: "Muscle" }))
			.toHaveTextContent("All muscles");
		await userEvent.click(sheet.getByRole("button", { name: "Apply filters" }));
		await expect
			.element(page.getByRole("button", { name: "Filters", exact: true }))
			.toHaveFocus();
		await expect.element(search).toHaveValue("bench");
		expect(lastFilters()).toMatchObject({
			search: "bench",
			primaryMuscleId: undefined,
			categoryId: undefined,
		});
	});

	it("discards a filter draft when the sheet closes without applying", async () => {
		await renderPage({ width: 390 });
		await userEvent.click(page.getByRole("button", { name: "Filters" }));
		const sheet = page.getByRole("dialog", { name: "Filters" });
		await userEvent.click(sheet.getByRole("combobox", { name: "Level" }));
		await userEvent.click(page.getByRole("option", { name: "Expert" }));
		await userEvent.click(
			sheet.getByRole("button", { name: "Close", exact: true }),
		);
		await expect
			.element(page.getByRole("button", { name: "Filters", exact: true }))
			.toHaveFocus();
		expect(lastFilters()).toMatchObject({ level: undefined });
	});

	it("keeps loading, empty-library and no-match states distinct", async () => {
		hooks.exercises.mockReturnValue({
			...listResult([]),
			data: undefined,
			isLoading: true,
		});
		const screen = await renderPage();
		await expect
			.element(page.getByRole("status", { name: "Loading exercises" }))
			.toBeVisible();

		hooks.exercises.mockReturnValue(listResult([]));
		screen.rerender(
			<QueryClientProvider client={new QueryClient()}>
				<ExercisesPage />
			</QueryClientProvider>,
		);
		await expect
			.element(page.getByRole("heading", { name: "No exercises available" }))
			.toBeVisible();

		const search = page.getByRole("searchbox", { name: "Search exercises" });
		await search.fill("zzz");
		await expect
			.element(page.getByRole("heading", { name: "No matching exercises" }))
			.toBeVisible();
		await expect
			.element(page.getByText("No exercises match “zzz”."))
			.toBeVisible();
		await userEvent.click(
			page
				.getByRole("complementary", { name: "Filters" })
				.getByRole("combobox", { name: "Equipment" }),
		);
		await userEvent.click(page.getByRole("option", { name: "Dumbbell" }));
		await expect
			.element(page.getByText("No exercises match “zzz” with these filters."))
			.toBeVisible();
		await userEvent.click(
			page.getByRole("button", { name: "Clear filters", exact: true }),
		);
		await expect.element(search).toHaveValue("zzz");
		await expect.element(search).toHaveFocus();
		await userEvent.click(
			page.getByRole("button", { name: "Clear search", exact: true }).last(),
		);
		await expect.element(search).toHaveValue("");
		await expect
			.element(page.getByRole("heading", { name: "No exercises available" }))
			.toBeVisible();
	});

	it("labels loaded rows as shown rather than a catalog total and loads more on scroll", async () => {
		hooks.exercises.mockReturnValue(
			listResult(catalog, { hasNextPage: true, isFetchingNextPage: false }),
		);
		hooks.inView.mockReturnValue({ ref: vi.fn(), inView: true });
		await renderPage();
		await expect
			.element(
				page.getByRole("heading", {
					name: "2 exercises shown, more load as you scroll",
				}),
			)
			.toBeVisible();
		await vi.waitFor(() => expect(hooks.fetchNextPage).toHaveBeenCalledOnce());
	});

	it("offers signed-in users their gyms, marking the default, and filters by its equipment", async () => {
		hooks.gyms.mockReturnValue({
			data: [
				{ id: "home", name: "Home Gym" },
				{ id: "club", name: "Club" },
			],
		});
		hooks.profile.mockReturnValue({ data: { defaultGymId: "home" } });
		hooks.gym.mockImplementation((id: string | undefined) => ({
			data: id === "club" ? { id, equipmentIds: ["dumbbell"] } : undefined,
		}));
		await renderPage();
		const rail = page.getByRole("complementary", { name: "Filters" });
		await userEvent.click(rail.getByRole("combobox", { name: "Gym" }));
		await expect
			.element(page.getByRole("option", { name: "Home Gym (Default)" }))
			.toBeVisible();
		await userEvent.click(page.getByRole("option", { name: "Club" }));
		await vi.waitFor(() =>
			expect(lastFilters()).toMatchObject({ equipmentIds: ["dumbbell"] }),
		);
		await expect
			.element(page.getByRole("button", { name: "Remove Gym filter: Club" }))
			.toBeVisible();
	});

	it("opens New exercise from the header and returns focus to it", async () => {
		await renderPage();
		const create = page.getByRole("button", { name: "New exercise" });
		await userEvent.click(create);
		const dialog = page.getByRole("dialog", { name: "New custom exercise" });
		await expect.element(dialog).toBeVisible();
		await userEvent.click(
			dialog.getByRole("button", { name: "Cancel", exact: true }),
		);
		await expect.element(dialog).not.toBeInTheDocument();
		await expect.element(create).toHaveFocus();
	});

	it("moves focus to search after deleting a custom exercise", async () => {
		hooks.deleteExercise.mockImplementation(async (id: string) => {
			catalog = catalog.filter((item) => item.id !== id);
			return { success: true };
		});
		await renderPage();
		await page
			.getByRole("searchbox", { name: "Search exercises" })
			.fill("press");
		await userEvent.click(
			page.getByRole("button", { name: "Landmine Press", exact: true }),
		);
		await userEvent.click(page.getByRole("button", { name: "Delete" }));
		await userEvent.click(
			page
				.getByRole("dialog", { name: "Delete Landmine Press?" })
				.getByRole("button", { name: "Delete exercise" }),
		);
		await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
		await expect
			.element(page.getByRole("searchbox", { name: "Search exercises" }))
			.toHaveFocus();
		await expect
			.element(page.getByRole("searchbox", { name: "Search exercises" }))
			.toHaveValue("press");
	});

	it("lets guests browse and read Overview without personal controls", async () => {
		await renderPage({ signedIn: false });
		await expect
			.element(page.getByRole("button", { name: /^History for/ }).first())
			.not.toBeInTheDocument();
		await expect
			.element(page.getByRole("button", { name: "New exercise" }))
			.not.toBeInTheDocument();
		await expect
			.element(page.getByRole("combobox", { name: "Gym" }))
			.not.toBeInTheDocument();
		expect(hooks.gyms).toHaveBeenCalledWith({ enabled: false });

		await userEvent.click(
			page.getByRole("button", { name: "Barbell Bench Press", exact: true }),
		);
		const dialog = page.getByRole("dialog", { name: "Barbell Bench Press" });
		await expect.element(dialog.getByText("Intermediate")).toBeVisible();
		await expect
			.element(dialog.getByRole("tab", { name: "History" }))
			.not.toBeInTheDocument();
		await expect
			.element(dialog.getByRole("button", { name: "Edit exercise" }))
			.not.toBeInTheDocument();
	});

	it("falls back to the dumbbell placeholder when a row image fails and recovers when its URL changes", async () => {
		catalog = [{ ...bench, imageUrl: "/broken-bench.jpg" }, press];
		const screen = await renderPage();
		const benchButton = page.getByRole("button", {
			name: "Barbell Bench Press",
			exact: true,
		});
		await expect.element(benchButton).toBeVisible();
		const brokenImg = benchButton
			.element()
			.querySelector('img[data-src="/broken-bench.jpg"]');
		expect(brokenImg).not.toBeNull();
		expect(
			benchButton.element().querySelector("svg.lucide-dumbbell"),
		).toBeNull();

		brokenImg?.dispatchEvent(new Event("error"));

		await vi.waitFor(() => {
			expect(
				benchButton
					.element()
					.querySelector('img[data-src="/broken-bench.jpg"]'),
			).toBeNull();
			const fallbackIcon = benchButton
				.element()
				.querySelector("svg.lucide-dumbbell");
			expect(fallbackIcon).not.toBeNull();
			expect(fallbackIcon?.getAttribute("aria-hidden")).toBe("true");
		});

		catalog = [{ ...bench, imageUrl: "/valid-bench.jpg" }, press];
		await screen.rerender(
			<QueryClientProvider client={new QueryClient()}>
				<ExercisesPage />
			</QueryClientProvider>,
		);

		await vi.waitFor(() => {
			expect(
				benchButton.element().querySelector('img[data-src="/valid-bench.jpg"]'),
			).not.toBeNull();
			expect(
				benchButton.element().querySelector("svg.lucide-dumbbell"),
			).toBeNull();
		});
	});
});

describe("Exercises browser while a chosen gym's equipment is not loaded", () => {
	const fetchMock = vi.fn<(input: string) => Promise<Response>>();
	/** Responses still to be given for the gym. The last one repeats. */
	let gymResponses: (() => Promise<Response>)[];
	const gym = async () =>
		createJsonSuccessResponse(
			createGym({ id: "club", equipmentIds: ["dumbbell"] }),
		);
	const failure = async () =>
		createJsonErrorResponse("Failed", { status: 500 });
	const listRequests = () =>
		fetchMock.mock.calls
			.map(([input]) => new URL(input, "http://openfit.test"))
			.filter((url) => url.pathname === "/api/exercises")
			.map((url) => url.searchParams.getAll("equipmentIds"));

	const filtered = page.getByRole("button", {
		name: "Landmine Press",
		exact: true,
	});
	const unfiltered = page.getByRole("button", {
		name: "Barbell Bench Press",
		exact: true,
	});
	const loading = page.getByRole("status", { name: "Loading exercises" });
	const failed = page.getByText("Could not load the gym's equipment.");
	const retry = page.getByRole("button", { name: "Retry loading equipment" });

	beforeEach(() => {
		vi.clearAllMocks();
		hooks.exercises.mockImplementation(useExercises);
		hooks.gym.mockImplementation(useGym);
		hooks.gyms.mockReturnValue({ data: [{ id: "club", name: "Club" }] });
		hooks.profile.mockReturnValue({ data: undefined });
		hooks.inView.mockReturnValue({ ref: vi.fn(), inView: false });
		gymResponses = [gym];
		fetchMock.mockImplementation(async (input) => {
			if (input.startsWith("/api/gyms/")) {
				const respond =
					gymResponses.length > 1 ? gymResponses.shift() : gymResponses[0];
				if (!respond) throw new Error(`Unexpected request: ${input}`);
				return respond();
			}
			return createJsonSuccessResponse({
				page: input.includes("equipmentIds=") ? [press] : [bench],
				isDone: true,
				continueCursor: null,
			});
		});
		vi.stubGlobal("fetch", fetchMock);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	async function chooseClub() {
		hooks.auth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		await page.viewport(1280, 800);
		await render(
			<QueryClientProvider client={createTestQueryClient()}>
				<ExercisesPage />
			</QueryClientProvider>,
		);
		await expect.element(unfiltered).toBeVisible();
		await userEvent.click(
			page
				.getByRole("complementary", { name: "Filters" })
				.getByRole("combobox", { name: "Gym" }),
		);
		await userEvent.click(page.getByRole("option", { name: "Club" }));
	}

	it("shows loading rows and no exercises until the equipment loads", async () => {
		const request = Promise.withResolvers<Response>();
		gymResponses = [() => request.promise];
		await chooseClub();

		await expect.element(loading).toBeVisible();
		await expect.element(unfiltered).not.toBeInTheDocument();
		await expect
			.element(page.getByRole("heading", { name: "Loading exercises" }))
			.toBeVisible();
		expect(listRequests()).toEqual([[]]);

		request.resolve(await gym());

		await expect.element(filtered).toBeVisible();
		await expect.element(loading).not.toBeInTheDocument();
		expect(listRequests()).toEqual([[], ["dumbbell"]]);
	});

	it("says the equipment could not be loaded and lists the filtered exercises after a retry", async () => {
		gymResponses = [failure, gym];
		await chooseClub();

		await expect.element(failed).toBeVisible();
		await expect.element(unfiltered).not.toBeInTheDocument();
		await expect.element(loading).not.toBeInTheDocument();
		await expect
			.element(page.getByRole("heading", { name: "No matching exercises" }))
			.not.toBeInTheDocument();

		await retry.click();

		await expect.element(filtered).toBeVisible();
		await expect.element(failed).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();
		await expect
			.element(page.getByRole("searchbox", { name: "Search exercises" }))
			.toHaveFocus();
	});

	it("lists every exercise when the gym filter is removed after a failure", async () => {
		gymResponses = [failure];
		await chooseClub();
		await expect.element(failed).toBeVisible();

		await page.getByRole("button", { name: "Remove Gym filter: Club" }).click();

		await expect.element(unfiltered).toBeVisible();
		await expect.element(failed).not.toBeInTheDocument();
	});
});
