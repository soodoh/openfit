import "@/styles/globals.css";
import {
	onlineManager,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import { createAuthClient } from "better-auth/react";
import type { ReactEventHandler } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { AuthProvider } from "@/components/providers/AuthProvider";
import { useExercises } from "@/hooks/queries/use-exercises";
import { useGym } from "@/hooks/queries/use-gyms";
import type { ExerciseDetail, ExerciseSummary } from "@/lib/types";
import {
	setInView,
	settle,
	useEndOfList,
	useUnreachedEndOfList,
} from "@/test/end-of-list";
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
} from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { infiniteQueryResult, queryResult } from "@/test/query-result";
import { getRouteComponent } from "@/test/route";
import ExercisesRoute from "./exercises";

const ExercisesPage = getRouteComponent(ExercisesRoute);

type Hooks = typeof import("@/hooks");

const hooks = vi.hoisted(() => ({
	auth: vi.fn(),
	authSession: vi.fn(),
	useExercises: vi.fn<Hooks["useExercises"]>(),
	useExercise: vi.fn<Hooks["useExercise"]>(),
	useExerciseHistory: vi.fn<Hooks["useExerciseHistory"]>(),
	useGyms: vi.fn<Hooks["useGyms"]>(),
	useGym: vi.fn<Hooks["useGym"]>(),
	useEquipment: vi.fn<Hooks["useEquipment"]>(),
	useUserProfile: vi.fn<Hooks["useUserProfile"]>(),
	useInView: vi.fn<Hooks["useInView"]>(),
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

vi.mock("@/components/providers/AuthProvider", async (importOriginal) => ({
	...(await importOriginal<object>()),
	useAuth: () => hooks.auth(),
}));

vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => hooks.authSession() },
}));

vi.mock("@/hooks", () => ({
	useCategories: () =>
		queryResult.loaded([
			{ id: "strength", name: "strength" },
			{ id: "stretching", name: "stretching" },
		]),
	useEquipment: hooks.useEquipment,
	useMuscleGroups: () =>
		queryResult.loaded([
			{ id: "chest", name: "chest" },
			{ id: "lats", name: "lats" },
		]),
	useExercises: hooks.useExercises,
	useExercise: hooks.useExercise,
	useExerciseHistory: hooks.useExerciseHistory,
	useGyms: hooks.useGyms,
	useGym: hooks.useGym,
	useUserProfile: hooks.useUserProfile,
	useInView: hooks.useInView,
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

const equipmentResult = queryResult.loaded([
	{ id: "barbell", name: "barbell" },
	{ id: "dumbbell", name: "dumbbell" },
]);

let catalog: ExerciseSummary[];

/** The full exercise behind a list row. */
function detailOf(summary: ExerciseSummary): ExerciseDetail {
	const { imageUrl } = summary;
	return {
		...summary,
		secondaryMuscleIds: [],
		instructions: [],
		imageUrls: imageUrl ? [imageUrl] : [],
		unassistedVersion: null,
		assistedVersions: [],
		storedUnassistedVersion: null,
	};
}

/** A loaded list with one page of exercises. */
function listResult(items: ExerciseSummary[], { hasNextPage = false } = {}) {
	return infiniteQueryResult.loaded(
		[
			{
				page: items,
				isDone: !hasNextPage,
				continueCursor: hasNextPage ? "next" : null,
			},
		],
		{
			fetchNextPage: hooks.fetchNextPage,
			hasNextPage,
		},
	);
}

/** History is fetched only for a chosen exercise, once its tab is open. */
function historyResult(id?: string, options?: { enabled?: boolean }) {
	return id && options?.enabled !== false
		? queryResult.loading()
		: queryResult.disabled();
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
	return hooks.useExercises.mock.lastCall?.[0];
}

describe("Exercises browser", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		catalog = [bench, press];
		hooks.useExercises.mockImplementation(() => listResult(catalog));
		hooks.useExercise.mockImplementation((id) =>
			id
				? queryResult.loaded(
						catalog
							.filter((item) => item.id === id)
							.map(detailOf)
							.at(0),
					)
				: queryResult.disabled(),
		);
		hooks.useExerciseHistory.mockImplementation(historyResult);
		hooks.useGyms.mockReturnValue(queryResult.loaded([]));
		hooks.useGym.mockImplementation((id) =>
			id ? queryResult.loading() : queryResult.disabled(),
		);
		hooks.useEquipment.mockReturnValue(equipmentResult);
		hooks.useUserProfile.mockReturnValue(queryResult.loaded(null));
		hooks.useInView.mockReturnValue({ ref: vi.fn(), inView: false });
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

	it("shows the placeholder in the row of a built-in exercise without an illustration", async () => {
		catalog = [
			createExerciseSummary({
				id: "pull-up",
				name: "Pull-Up",
				catalogKey: "pull-up",
			}),
			press,
		];
		await renderPage();
		const rows = page
			.getByRole("list", { name: "Exercises" })
			.getByRole("listitem");

		await expect
			.element(
				rows.filter({ hasText: "Pull-Up" }).getByTestId("exercise-placeholder"),
			)
			.toBeVisible();
		await expect
			.element(
				rows
					.filter({ hasText: "Landmine Press" })
					.getByTestId("exercise-placeholder"),
			)
			.not.toBeInTheDocument();
	});

	it("does not call an exercise bodyweight when the equipment names fail to load", async () => {
		hooks.useEquipment.mockReturnValue(queryResult.failed());
		await renderPage();
		const rows = page.getByRole("list", { name: "Exercises" });
		await expect
			.element(rows.getByText("Chest · Intermediate", { exact: true }))
			.toBeVisible();
		await expect
			.element(rows.getByText("Chest · Bodyweight · Beginner"))
			.toBeVisible();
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
		expect(hooks.useExerciseHistory).toHaveBeenLastCalledWith("bench", {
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
		hooks.useExercises.mockReturnValue(infiniteQueryResult.loading());
		const screen = await renderPage();
		await expect
			.element(page.getByRole("status", { name: "Loading exercises" }))
			.toBeVisible();

		hooks.useExercises.mockReturnValue(listResult([]));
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
		hooks.useExercises.mockReturnValue(
			listResult(catalog, { hasNextPage: true }),
		);
		hooks.useInView.mockReturnValue({ ref: vi.fn(), inView: true });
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
		hooks.useGyms.mockReturnValue(
			queryResult.loaded([
				createGym({ id: "home", name: "Home Gym" }),
				createGym({ id: "club", name: "Club" }),
			]),
		);
		hooks.useUserProfile.mockReturnValue(
			queryResult.loaded(createUserProfile({ defaultGymId: "home" })),
		);
		hooks.useGym.mockImplementation((id) =>
			id
				? queryResult.loaded(createGym({ id, equipmentIds: ["dumbbell"] }))
				: queryResult.disabled(),
		);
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
		expect(hooks.useGyms).toHaveBeenCalledWith({ enabled: false });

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
	let api: ReturnType<typeof stubFetch>;
	const gym = succeedWith(
		createGym({ id: "club", equipmentIds: ["dumbbell"] }),
	);
	const failure = failWith();
	const listRequests = () =>
		api
			.calls("/api/exercises")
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
		hooks.useExercises.mockImplementation(useExercises);
		hooks.useGym.mockImplementation(useGym);
		hooks.useGyms.mockReturnValue(
			queryResult.loaded([createGym({ id: "club", name: "Club" })]),
		);
		hooks.useUserProfile.mockReturnValue(queryResult.loaded(null));
		hooks.useEquipment.mockReturnValue(equipmentResult);
		hooks.useInView.mockReturnValue({ ref: vi.fn(), inView: false });
		api = stubFetch({
			"/api/gyms/club": gym,
			"/api/exercises": (url) =>
				createJsonSuccessResponse({
					page: url.searchParams.has("equipmentIds") ? [press] : [bench],
					isDone: true,
					continueCursor: null,
				}),
		});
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
		const request = holdAnswer();
		api.answer("/api/gyms/club", request);
		await chooseClub();

		await expect.element(loading).toBeVisible();
		await expect.element(unfiltered).not.toBeInTheDocument();
		await expect
			.element(page.getByRole("heading", { name: "Loading exercises" }))
			.toBeVisible();
		expect(listRequests()).toEqual([[]]);

		request.release(gym);

		await expect.element(filtered).toBeVisible();
		await expect.element(loading).not.toBeInTheDocument();
		expect(listRequests()).toEqual([[], ["dumbbell"]]);
	});

	it("says the equipment could not be loaded and lists the filtered exercises after a retry", async () => {
		api.answer("/api/gyms/club", failure, gym);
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
		api.answer("/api/gyms/club", failure);
		await chooseClub();
		await expect.element(failed).toBeVisible();

		await page.getByRole("button", { name: "Remove Gym filter: Club" }).click();

		await expect.element(unfiltered).toBeVisible();
		await expect.element(failed).not.toBeInTheDocument();
	});
});

describe("Exercises browser while the exercise list is not loaded", () => {
	let api: ReturnType<typeof stubFetch>;
	const listOf = (items: ExerciseSummary[]) =>
		succeedWith({ page: items, isDone: true, continueCursor: null });
	const failure = failWith();
	/** Replaces the answer to list requests, as the server recovers or breaks. */
	const answerList = (answer: FetchAnswer) =>
		api.answer("/api/exercises", answer);

	const failed = page.getByText("Could not load exercises.");
	const retry = page.getByRole("button", { name: "Retry loading exercises" });
	const loading = page.getByText("Loading exercises…");
	const search = page.getByRole("searchbox", { name: "Search exercises" });
	const results = page.getByRole("list", { name: "Exercises" });
	const notListed = page.getByRole("heading", { name: "Exercises not listed" });
	const emptyLibrary = page.getByRole("heading", {
		name: "No exercises available",
	});
	const noMatches = page.getByRole("heading", {
		name: "No matching exercises",
	});
	const noneCounted = page.getByRole("heading", { name: "0 exercises" });

	beforeEach(() => {
		vi.clearAllMocks();
		hooks.useExercises.mockImplementation(useExercises);
		hooks.useGym.mockImplementation(useGym);
		hooks.useGyms.mockReturnValue(
			queryResult.loaded([createGym({ id: "club", name: "Club" })]),
		);
		hooks.useUserProfile.mockReturnValue(queryResult.loaded(null));
		hooks.useEquipment.mockReturnValue(equipmentResult);
		hooks.useInView.mockReturnValue({ ref: vi.fn(), inView: false });
		api = stubFetch({ "/api/exercises": failure });
	});

	afterEach(() => {
		onlineManager.setOnline(true);
		vi.unstubAllGlobals();
	});

	/** Keeps a query that is no longer shown, as the app's client does. */
	async function renderWithQueries() {
		hooks.auth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		await page.viewport(1280, 800);
		const queryClient = createTestQueryClient({
			defaultOptions: { queries: { gcTime: 60_000 } },
		});
		await render(
			<QueryClientProvider client={queryClient}>
				<ExercisesPage />
			</QueryClientProvider>,
		);
		return queryClient;
	}

	async function expectNoFalseState() {
		await expect.element(notListed).toBeInTheDocument();
		await expect.element(emptyLibrary).not.toBeInTheDocument();
		await expect.element(noMatches).not.toBeInTheDocument();
		await expect.element(noneCounted).not.toBeInTheDocument();
	}

	async function chooseFilter(field: string, option: string) {
		await userEvent.click(
			page
				.getByRole("complementary", { name: "Filters" })
				.getByRole("combobox", { name: field }),
		);
		await userEvent.click(page.getByRole("option", { name: option }));
	}

	it("shows a first load paused offline as loading, with and without a search or filter", async () => {
		answerList(listOf([bench]));
		onlineManager.setOnline(false);
		await renderWithQueries();
		const expectLoading = async () => {
			await expect
				.element(page.getByRole("status", { name: "Loading exercises" }))
				.toBeVisible();
			await expect
				.element(page.getByRole("heading", { name: "Loading exercises" }))
				.toBeVisible();
			await expect.element(emptyLibrary).not.toBeInTheDocument();
			await expect.element(noMatches).not.toBeInTheDocument();
			await expect.element(noneCounted).not.toBeInTheDocument();
		};
		await expectLoading();

		await search.fill("press");
		await expectLoading();

		await chooseFilter("Level", "Expert");
		await expectLoading();
		expect(api.calls()).toEqual([]);

		onlineManager.setOnline(true);
		await expect
			.element(results.getByText("Barbell Bench Press"))
			.toBeVisible();
	});

	it("offers a retry instead of calling the library empty or unmatched", async () => {
		await renderWithQueries();
		await expect.element(failed).toBeVisible();
		await expect.element(retry).toBeVisible();
		await expectNoFalseState();

		await search.fill("press");
		await expect.element(failed).toBeVisible();
		await expectNoFalseState();

		await chooseFilter("Level", "Expert");
		await expect.element(failed).toBeVisible();
		await expect.element(retry).toBeVisible();
		await expectNoFalseState();
	});

	it("lists the exercises after a retry and moves focus from Retry to search", async () => {
		await renderWithQueries();
		await expect.element(failed).toBeVisible();
		const request = holdAnswer();
		answerList(request);

		await retry.click();

		await expect.element(loading).toBeVisible();
		await expect.element(retry).toHaveFocus();
		await expect.element(retry).toHaveAttribute("aria-disabled", "true");
		await expectNoFalseState();

		request.release(listOf([bench]));

		await expect
			.element(results.getByText("Barbell Bench Press"))
			.toBeVisible();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(loading).not.toBeInTheDocument();
		await expect.element(search).toHaveFocus();
	});

	it("shows the empty library once a retry finds no exercises", async () => {
		await renderWithQueries();
		await expect.element(failed).toBeVisible();
		answerList(listOf([]));

		await retry.click();

		await expect.element(emptyLibrary).toBeVisible();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(search).toHaveFocus();
	});

	it("shows the no-match state once a retry of a search finds nothing", async () => {
		await renderWithQueries();
		await search.fill("zzz");
		await expect.element(failed).toBeVisible();
		answerList(listOf([]));

		await retry.click();

		await expect.element(noMatches).toBeVisible();
		await expect.element(retry).not.toBeInTheDocument();
	});

	it("does not carry a failure or its pending retry over to another search or filter", async () => {
		await renderWithQueries();
		await expect.element(failed).toBeVisible();
		answerList(holdAnswer());
		await retry.click();
		await expect.element(loading).toBeVisible();

		const searched = holdAnswer();
		answerList(searched);
		await search.fill("press");

		await expect
			.element(page.getByRole("status", { name: "Loading exercises" }))
			.toBeVisible();
		await expect.element(loading).not.toBeInTheDocument();
		await expect.element(failed).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();

		searched.release(listOf([press]));
		await expect.element(results.getByText("Landmine Press")).toBeVisible();

		answerList(failure);
		await chooseFilter("Level", "Expert");
		await expect.element(failed).toBeVisible();

		answerList(listOf([bench]));
		await chooseFilter("Level", "Beginner");
		await expect
			.element(results.getByText("Barbell Bench Press"))
			.toBeVisible();
		await expect.element(failed).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();
	});

	it("shows a list it already has as soon as the failed search is cleared", async () => {
		answerList(listOf([bench]));
		await renderWithQueries();
		await expect
			.element(results.getByText("Barbell Bench Press"))
			.toBeVisible();
		answerList(failure);
		await search.fill("zzz");
		await expect.element(failed).toBeVisible();

		answerList(holdAnswer());
		await search.fill("");

		await expect
			.element(results.getByText("Barbell Bench Press"))
			.toBeVisible();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(loading).not.toBeInTheDocument();
	});

	it("leaves a pending retry behind when a gym's equipment has to load first", async () => {
		hooks.useGym.mockReturnValue(queryResult.loading());
		await renderWithQueries();
		await expect.element(failed).toBeVisible();
		answerList(holdAnswer());
		await retry.click();
		await expect.element(loading).toBeVisible();

		await chooseFilter("Gym", "Club");

		await expect
			.element(page.getByRole("status", { name: "Loading exercises" }))
			.toBeVisible();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(loading).not.toBeInTheDocument();
		await expect.element(failed).not.toBeInTheDocument();
	});

	it("keeps the listed exercises when a background refetch fails", async () => {
		answerList(listOf([bench]));
		const queryClient = await renderWithQueries();
		await expect
			.element(results.getByText("Barbell Bench Press"))
			.toBeVisible();
		answerList(failure);

		await queryClient.refetchQueries();

		await vi.waitFor(() =>
			expect(hooks.useExercises.mock.results.at(-1)?.value.isError).toBe(true),
		);
		await expect
			.element(results.getByText("Barbell Bench Press"))
			.toBeVisible();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(failed).not.toBeInTheDocument();
	});

	it("reports the gym's equipment before the list, then the filtered list", async () => {
		api.answer("/api/gyms/club", failure);
		await renderWithQueries();
		await expect.element(failed).toBeVisible();
		await chooseFilter("Gym", "Club");

		const equipmentFailed = page.getByText(
			"Could not load the gym's equipment.",
		);
		await expect.element(equipmentFailed).toBeVisible();
		await expect.element(failed).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();

		api.answer(
			"/api/gyms/club",
			succeedWith(createGym({ id: "club", equipmentIds: ["dumbbell"] })),
		);
		await page.getByRole("button", { name: "Retry loading equipment" }).click();

		await expect.element(failed).toBeVisible();
		await expect.element(retry).toBeVisible();
		await expect.element(equipmentFailed).not.toBeInTheDocument();
		await expectNoFalseState();
		await expect.element(search).toHaveFocus();
	});
});

describe("Exercises browser when a further page cannot be loaded", () => {
	let api: ReturnType<typeof stubFetch>;
	const error = page.getByText("Could not load more exercises.");
	const loading = page.getByText("Loading more exercises…");
	const retry = page.getByRole("button", {
		name: "Retry loading more exercises",
	});
	const search = page.getByRole("searchbox", { name: "Search exercises" });
	const results = page.getByRole("list", { name: "Exercises" });

	const success = (
		items: ExerciseSummary[],
		continueCursor: string | null = null,
	) =>
		succeedWith({
			page: items,
			isDone: continueCursor === null,
			continueCursor,
		});
	const failure = failWith();

	/** Answers the requests for a further page. The first page always loads. */
	let nextPage: FetchAnswer;
	const list: FetchAnswer = (url) =>
		url.searchParams.has("cursor")
			? nextPage(url)
			: success([bench], "second")(url);
	const nextPageRequests = () =>
		api.calls("/api/exercises").filter((url) => url.searchParams.has("cursor"))
			.length;
	beforeEach(() => {
		vi.clearAllMocks();
		hooks.useExercises.mockImplementation(useExercises);
		hooks.useGyms.mockReturnValue(queryResult.loaded([]));
		hooks.useGym.mockReturnValue(queryResult.disabled());
		hooks.useEquipment.mockReturnValue(equipmentResult);
		hooks.useUserProfile.mockReturnValue(queryResult.loaded(null));
		hooks.useInView.mockImplementation(useEndOfList);
		nextPage = failure;
		api = stubFetch({ "/api/exercises": list });
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	async function renderExercises() {
		hooks.auth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		await page.viewport(1280, 800);
		const queryClient = createTestQueryClient({
			defaultOptions: { queries: { gcTime: 60_000 } },
		});
		await render(
			<QueryClientProvider client={queryClient}>
				<ExercisesPage />
			</QueryClientProvider>,
		);
		return queryClient;
	}

	async function renderFailedNextPage() {
		const queryClient = await renderExercises();
		await expect.element(error).toBeVisible();
		return queryClient;
	}

	/**
	 * A refetch of the listed exercises fails before the end of the list is
	 * reached, which leaves the query in error. The next page is then held.
	 */
	async function renderFailedRefetch() {
		hooks.useInView.mockImplementation(useUnreachedEndOfList);
		const queryClient = await renderExercises();
		await expect
			.element(results.getByText("Barbell Bench Press"))
			.toBeVisible();
		api.answer("/api/exercises", failure);
		await queryClient.refetchQueries();
		expect(queryClient.getQueryCache().getAll()[0]?.state.status).toBe("error");
		api.answer("/api/exercises", list);
		const response = holdAnswer();
		nextPage = response;
		return { queryClient, response };
	}

	async function expectNoNextPageFailure() {
		await settle();
		await expect.element(error).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();
	}

	it("loads a further page after a failed refetch without calling it failed", async () => {
		const { response } = await renderFailedRefetch();

		setInView(true);

		await vi.waitFor(() => expect(nextPageRequests()).toBe(1));
		await expectNoNextPageFailure();
		await expect
			.element(page.getByRole("status", { name: "Loading more exercises" }))
			.toBeVisible();
		await expect
			.element(
				page.getByRole("heading", {
					name: "1 exercise shown, more load as you scroll",
				}),
			)
			.toBeVisible();

		response.release(success([press]));

		await expect.element(results.getByText("Landmine Press")).toBeVisible();
	});

	it("asks again for a page that a refetch cancelled after an earlier failed one", async () => {
		const { queryClient } = await renderFailedRefetch();
		setInView(true);
		await vi.waitFor(() => expect(nextPageRequests()).toBe(1));

		await queryClient.invalidateQueries();

		await vi.waitFor(() => expect(nextPageRequests()).toBe(2));
		await expectNoNextPageFailure();
	});

	it("asks for the page once, keeps the listed exercises and offers a retry", async () => {
		await renderFailedNextPage();

		await expect
			.element(results.getByText("Barbell Bench Press"))
			.toBeVisible();
		await expect.element(retry).toBeVisible();
		await expect
			.element(page.getByRole("heading", { name: "1 exercise shown" }))
			.toBeVisible();
		await expect
			.element(page.getByText("more load as you scroll"))
			.not.toBeInTheDocument();
		await settle();
		expect(nextPageRequests()).toBe(1);

		setInView(false);
		await settle();
		setInView(true);
		await settle();

		expect(nextPageRequests()).toBe(1);
		await expect.element(error).toBeVisible();
	});

	it("appends the retried page, moves focus to it and resumes loading on scroll", async () => {
		await renderFailedNextPage();
		const response = holdAnswer();
		const third = holdAnswer();
		nextPage = (url) =>
			url.searchParams.get("cursor") === "second" ? response(url) : third(url);

		await retry.click();

		await expect.element(loading).toBeVisible();
		await expect.element(retry).toHaveFocus();
		await expect.element(retry).toHaveAttribute("aria-disabled", "true");
		await expect
			.element(page.getByRole("heading", { name: "1 exercise shown" }))
			.toBeVisible();
		await expect
			.element(page.getByText("more load as you scroll"))
			.not.toBeInTheDocument();
		await expect
			.element(page.getByRole("status", { name: "Loading more exercises" }))
			.not.toBeInTheDocument();

		response.release(success([press], "third"));

		await expect.element(results.getByText("Landmine Press")).toBeVisible();
		await expect
			.element(results.getByText("Barbell Bench Press"))
			.toBeVisible();
		await expect
			.element(
				results.getByRole("button", { name: "Landmine Press", exact: true }),
			)
			.toHaveFocus();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(error).not.toBeInTheDocument();
		await vi.waitFor(() => expect(nextPageRequests()).toBe(3));
		third.release(success([]));
	});

	it("moves focus to the last exercise when the retried page is empty", async () => {
		await renderFailedNextPage();
		nextPage = success([]);

		await retry.click();

		await expect.element(retry).not.toBeInTheDocument();
		await expect
			.element(
				results.getByRole("button", {
					name: "Barbell Bench Press",
					exact: true,
				}),
			)
			.toHaveFocus();
	});

	it("shows the error again, without asking again, when the retry fails", async () => {
		await renderFailedNextPage();

		await retry.click();

		await vi.waitFor(() => expect(nextPageRequests()).toBe(2));
		await expect.element(error).toBeVisible();
		await expect.element(retry).toHaveFocus();
		await settle();
		expect(nextPageRequests()).toBe(2);
		await expect
			.element(results.getByText("Barbell Bench Press"))
			.toBeVisible();
	});

	it("keeps the error through a refetch of the listed exercises", async () => {
		const queryClient = await renderFailedNextPage();

		await queryClient.refetchQueries();
		await settle();

		expect(nextPageRequests()).toBe(1);
		await expect.element(error).toBeVisible();
		await expect.element(retry).toBeVisible();
	});

	it("leaves the error behind when the search or a filter changes", async () => {
		await renderFailedNextPage();
		api.answer("/api/exercises", success([press]));

		await search.fill("press");

		await expect.element(results.getByText("Landmine Press")).toBeVisible();
		await expect.element(error).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();

		await userEvent.click(
			page
				.getByRole("complementary", { name: "Filters" })
				.getByRole("combobox", { name: "Level" }),
		);
		await userEvent.click(page.getByRole("option", { name: "Beginner" }));

		await expect.element(results.getByText("Landmine Press")).toBeVisible();
		await expect.element(error).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();
	});
});

describe("Exercises browser when the session check fails", () => {
	const session = { session: { id: "session-1" }, user: { id: "user-1" } };

	beforeEach(async () => {
		vi.clearAllMocks();
		const { useAuth } = await vi.importActual<
			typeof import("@/components/providers/AuthProvider")
		>("@/components/providers/AuthProvider");
		hooks.auth.mockImplementation(useAuth);
		hooks.useExercises.mockImplementation(() => listResult([bench]));
		hooks.useExercise.mockReturnValue(queryResult.loaded(detailOf(bench)));
		hooks.useExerciseHistory.mockImplementation(historyResult);
		hooks.useGyms.mockReturnValue(
			queryResult.loaded([createGym({ name: "Club" })]),
		);
		hooks.useGym.mockReturnValue(queryResult.disabled());
		hooks.useEquipment.mockReturnValue(equipmentResult);
		hooks.useUserProfile.mockReturnValue(queryResult.loaded(null));
		hooks.useInView.mockReturnValue({ ref: vi.fn(), inView: false });
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	/** The real provider and auth client, so a retry looks as it does in the app. */
	async function renderWithSession(answer: FetchAnswer) {
		const api = stubFetch({ "/api/auth/get-session": answer });
		const client = createAuthClient({ baseURL: window.location.origin });
		hooks.authSession.mockImplementation(client.useSession);
		await page.viewport(1280, 800);
		await render(
			<AuthProvider>
				<QueryClientProvider client={new QueryClient()}>
					<ExercisesPage />
				</QueryClientProvider>
			</AuthProvider>,
		);
		return { api, client };
	}

	const message = () => page.getByText("Could not check your session.");
	const retry = () => page.getByRole("button", { name: "Retry session check" });
	const newExercise = () => page.getByRole("button", { name: "New exercise" });
	const gymFilter = () => page.getByRole("combobox", { name: "Gym" });
	const search = () =>
		page.getByRole("searchbox", { name: "Search exercises" });

	it("says so with a retry and keeps the public catalog usable", async () => {
		await renderWithSession(failWith());

		await expect.element(message()).toBeVisible();
		await expect.element(retry()).toBeVisible();
		await expect
			.element(page.getByRole("list", { name: "Exercises" }))
			.toBeVisible();
		await userEvent.fill(search(), "bench");
		expect(lastFilters()).toMatchObject({ search: "bench" });
		await expect
			.element(page.getByRole("combobox", { name: "Level" }))
			.toBeEnabled();
		await expect.element(newExercise()).not.toBeInTheDocument();
	});

	it("shows the signed-in controls after a retry and moves focus to search", async () => {
		const { api } = await renderWithSession(failWith());
		await expect.element(retry()).toBeVisible();

		const held = holdAnswer();
		api.answer("/api/auth/get-session", held);
		await userEvent.click(retry());

		// The button stays, with focus, while the check is made again
		await expect
			.element(page.getByText("Checking your session…"))
			.toBeVisible();
		await expect.element(retry()).toHaveFocus();
		await expect.element(retry()).toHaveAttribute("aria-disabled", "true");

		held.release(succeedWith(session));

		await expect.element(newExercise()).toBeVisible();
		await expect.element(gymFilter()).toBeVisible();
		await expect.element(retry()).not.toBeInTheDocument();
		await expect.element(message()).not.toBeInTheDocument();
		await expect.element(search()).toHaveFocus();
	});

	it("keeps focus on Retry when the check fails again", async () => {
		const { api } = await renderWithSession(failWith());
		await expect.element(retry()).toBeVisible();

		await userEvent.click(retry());

		await vi.waitFor(() =>
			expect(api.calls("/api/auth/get-session")).toHaveLength(2),
		);
		await expect.element(message()).toBeVisible();
		await expect.element(retry()).toHaveFocus();
		await expect.element(retry()).toHaveAttribute("aria-disabled", "false");
	});

	it.each([
		["a null session", succeedWith(null)],
		["a 401", failWith(401)],
	])("says nothing to a guest with %s", async (_, answer) => {
		const { client } = await renderWithSession(answer);
		await vi.waitFor(() =>
			expect(client.$store.atoms.session?.get().isPending).toBe(false),
		);

		await expect.element(search()).toBeVisible();
		await expect.element(message()).not.toBeInTheDocument();
		await expect.element(retry()).not.toBeInTheDocument();
		await expect.element(newExercise()).not.toBeInTheDocument();
	});

	it("leaves retired lookups out of the filters but names them on exercises", async () => {
		hooks.useEquipment.mockReturnValue(
			queryResult.loaded([
				{ id: "barbell", name: "barbell", retired: true },
				{ id: "dumbbell", name: "dumbbell" },
			]),
		);
		await renderPage();
		const benchRow = page
			.getByRole("list", { name: "Exercises" })
			.getByRole("listitem")
			.filter({ hasText: "Barbell Bench Press" });
		await expect
			.element(benchRow.getByText("Chest · Barbell · Intermediate"))
			.toBeVisible();

		const rail = page.getByRole("complementary", { name: "Filters" });
		await userEvent.click(rail.getByRole("combobox", { name: "Equipment" }));

		await expect
			.element(page.getByRole("option", { name: "Dumbbell" }))
			.toBeVisible();
		await expect
			.element(page.getByRole("option", { name: "Barbell" }))
			.not.toBeInTheDocument();
	});
});
