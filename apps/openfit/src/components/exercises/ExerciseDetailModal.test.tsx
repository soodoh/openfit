import "@/styles/globals.css";
import { focusManager, onlineManager } from "@tanstack/react-query";
import { createAuthClient } from "better-auth/react";
import { type ReactEventHandler, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { AuthProvider } from "@/components/providers/AuthProvider";
import { useExercise, useExerciseHistory } from "@/hooks/queries/use-exercises";
import type { ExerciseHistoryResponse } from "@/lib/api-types";
import type { UpdateCustomExerciseInput } from "@/lib/contracts/exercise";
import { queryKeys } from "@/lib/query-keys";
import type { ExerciseDetail, ExerciseSummary } from "@/lib/types";
import {
	type FetchAnswer,
	failWith,
	holdAnswer,
	stubFetch,
	succeedWith,
} from "@/test/fetch";
import { createExerciseDetail, createExerciseSummary } from "@/test/fixtures";
import { createTestQueryWrapper } from "@/test/query-client";
import { queryResult } from "@/test/query-result";
import { regainWindowFocus } from "@/test/window-focus";
import { ExerciseDetailModal } from "./ExerciseDetailModal";

type Hooks = typeof import("@/hooks");

const hooks = vi.hoisted(() => ({
	auth: vi.fn(),
	authSession: vi.fn(),
	useExercise: vi.fn<Hooks["useExercise"]>(),
	useExerciseHistory: vi.fn<Hooks["useExerciseHistory"]>(),
	update: vi.fn(),
	remove: vi.fn(),
	toast: vi.fn(),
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

vi.mock("@/lib/toast", () => ({
	toast: { success: hooks.toast, error: vi.fn() },
}));

vi.mock("@/hooks", () => ({
	useExercise: hooks.useExercise,
	useExerciseHistory: hooks.useExerciseHistory,
	useUpdateUserExercise: () => ({ mutateAsync: hooks.update }),
	useCreateUserExercise: () => ({ mutateAsync: vi.fn() }),
	useDeleteUserExercise: () => ({ mutateAsync: hooks.remove }),
	useExerciseSearch: () => queryResult.disabled(),
	useCategories: () =>
		queryResult.loaded([{ id: "strength", name: "strength" }]),
	useEquipment: () => queryResult.loaded([{ id: "barbell", name: "barbell" }]),
	useMuscleGroups: () =>
		queryResult.loaded([
			{ id: "chest", name: "chest" },
			{ id: "triceps", name: "triceps" },
			{ id: "shoulders", name: "shoulders" },
		]),
}));

/** What an opener passes: the exercise as its own row shows it. */
type OpenedExercise = Pick<ExerciseSummary, "id" | "name" | "imageUrl"> &
	Partial<Pick<ExerciseSummary, "builtIn">>;

const bench = createExerciseDetail({
	id: "bench",
	name: "Bench Press",
	categoryId: "strength",
	equipmentId: "barbell",
	level: "intermediate",
	force: "push",
	mechanic: "compound",
	primaryMuscleIds: ["chest", "triceps"],
	secondaryMuscleIds: ["shoulders"],
	instructions: ["Set your shoulders", "Press the bar"],
	imageUrls: ["/bench-1.jpg", "/bench-2.jpg"],
});
const benchRow: OpenedExercise = {
	id: "bench",
	name: "Bench Press",
	imageUrl: "/bench-cover.jpg",
};
const landmineFields = {
	id: "landmine",
	name: "Landmine Press",
	categoryId: "strength",
	level: "beginner" as const,
	force: "push" as const,
	primaryMuscleIds: ["shoulders"],
	secondaryMuscleIds: [],
	instructions: ["Brace"],
	createdByUserId: "user-1",
};
const landmine = createExerciseDetail(landmineFields);
const landmineRow: OpenedExercise = {
	id: "landmine",
	name: "Landmine Press",
	imageUrl: null,
};

const noHistory: ExerciseHistoryResponse = {
	exerciseId: "bench",
	personalBests: {
		loadType: "external",
		maxWeight: null,
		bestE1rm: null,
		bestSetVolume: null,
		totalSessions: 0,
	},
	sessions: [],
};

let stored: Record<string, ExerciseDetail>;

function Harness({
	exercise,
	initialView,
	onDeleted,
}: {
	exercise: OpenedExercise;
	initialView?: "overview" | "history";
	onDeleted?: () => void;
}) {
	const [open, setOpen] = useState(false);
	const after = useRef<HTMLElement | null>(null);
	const browse = useRef<HTMLButtonElement>(null);
	return (
		<>
			<button type="button" onClick={() => setOpen(true)}>
				Open details
			</button>
			<button ref={browse} type="button">
				Search
			</button>
			<ExerciseDetailModal
				exercise={exercise}
				initialView={initialView}
				open={open}
				returnFocusRef={after}
				onDeleted={() => {
					after.current = browse.current;
					onDeleted?.();
				}}
				onClose={() => setOpen(false)}
			/>
		</>
	);
}

async function openDetail(
	exercise: OpenedExercise,
	{
		signedIn = true,
		wrapper = createTestQueryWrapper().wrapper,
		...props
	}: {
		signedIn?: boolean;
		wrapper?: ReturnType<typeof createTestQueryWrapper>["wrapper"];
		initialView?: "overview" | "history";
		onDeleted?: () => void;
	} = {},
) {
	hooks.auth.mockReturnValue({ isAuthenticated: signedIn, isLoading: false });
	await page.viewport(1280, 800);
	const screen = await render(<Harness exercise={exercise} {...props} />, {
		wrapper,
	});
	const opener = page.getByRole("button", { name: "Open details" });
	await userEvent.click(opener);
	const dialog = page.getByRole("dialog");
	await expect.element(dialog).toBeVisible();
	return { dialog, opener, screen };
}

describe("ExerciseDetailModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		stored = { bench, landmine };
		hooks.useExercise.mockImplementation((id) =>
			id ? queryResult.loaded(stored[id]) : queryResult.disabled(),
		);
		// History is fetched only for a chosen exercise, once its tab is open
		hooks.useExerciseHistory.mockImplementation((id, options) =>
			id && options?.enabled !== false
				? queryResult.loading()
				: queryResult.disabled(),
		);
		hooks.update.mockImplementation(
			async (input: { id: string } & UpdateCustomExerciseInput) => {
				stored = { ...stored, [input.id]: { ...stored[input.id], ...input } };
				return { success: true };
			},
		);
		hooks.remove.mockResolvedValue({ success: true });
	});

	it("shows guests the full Overview without tabs, history or custom actions", async () => {
		const { dialog, opener } = await openDetail(benchRow, { signedIn: false });
		await expect
			.element(dialog.getByRole("heading", { name: "Bench Press" }))
			.toBeVisible();
		for (const text of [
			"Strength",
			"Intermediate",
			"Barbell",
			"Push",
			"Compound",
			"Chest",
			"Triceps",
			"Shoulders",
			"Set your shoulders",
		]) {
			await expect
				.element(dialog.getByText(text, { exact: true }))
				.toBeVisible();
		}
		await expect
			.element(dialog.getByAltText("Bench Press - image 1"))
			.toBeInTheDocument();
		await expect.element(dialog.getByRole("tab")).not.toBeInTheDocument();
		await expect
			.element(dialog.getByRole("button", { name: "Edit exercise" }))
			.not.toBeInTheDocument();
		expect(hooks.useExerciseHistory).toHaveBeenLastCalledWith("bench", {
			enabled: false,
		});
		await userEvent.click(
			dialog.getByRole("button", { name: "Close", exact: true }),
		);
		await expect.element(dialog).not.toBeInTheDocument();
		await expect.element(opener).toHaveFocus();
	});

	it("falls back to the row's image and name before details load", async () => {
		stored = {};
		const { dialog } = await openDetail(benchRow, { signedIn: false });
		await expect
			.element(dialog.getByRole("heading", { name: "Bench Press" }))
			.toBeVisible();
		await expect
			.element(dialog.getByRole("img", { name: "Bench Press" }))
			.toBeInTheDocument();
	});

	it("falls back to the dumbbell icon when the header thumbnail fails and recovers when its URL changes", async () => {
		stored = {};
		const { dialog, screen } = await openDetail(
			{ ...benchRow, imageUrl: "/broken-cover.jpg" },
			{ signedIn: false },
		);
		const headerImg = dialog.getByRole("img", { name: "Bench Press" });
		await expect
			.element(headerImg)
			.toHaveAttribute("data-src", "/broken-cover.jpg");

		headerImg.element().dispatchEvent(new Event("error"));

		await expect.element(headerImg).not.toBeInTheDocument();
		const fallbackIcon = dialog.element().querySelector("svg.lucide-dumbbell");
		expect(fallbackIcon).not.toBeNull();
		expect(fallbackIcon?.getAttribute("aria-hidden")).toBe("true");

		await screen.rerender(
			<Harness
				exercise={{
					...benchRow,
					imageUrl: "/valid-cover.jpg",
				}}
			/>,
		);

		await expect
			.element(dialog.getByRole("img", { name: "Bench Press" }))
			.toHaveAttribute("data-src", "/valid-cover.jpg");
		expect(dialog.element().querySelector("svg.lucide-dumbbell")).toBeNull();
	});

	it("omits failed gallery images, hides carousel controls when one remains, and omits the gallery when all fail", async () => {
		stored.bench = {
			...bench,
			imageUrls: ["/bench-1.jpg", "/bench-2.jpg", "/bench-3.jpg"],
		};
		const { dialog } = await openDetail(
			{ ...benchRow, imageUrl: "/bench-1.jpg" },
			{ signedIn: false },
		);

		await expect.element(dialog.getByRole("region")).toBeInTheDocument();
		await expect
			.element(dialog.getByRole("button", { name: "Previous slide" }))
			.toBeInTheDocument();
		await expect
			.element(dialog.getByRole("button", { name: "Next slide" }))
			.toBeInTheDocument();
		await expect
			.element(dialog.getByRole("button", { name: "Go to slide 3" }))
			.toBeInTheDocument();

		const galleryFirst = dialog.getByAltText("Bench Press - image 1");
		const headerThumb = dialog.getByRole("img", {
			name: "Bench Press",
			exact: true,
		});
		await expect
			.element(headerThumb)
			.toHaveAttribute("data-src", "/bench-1.jpg");
		const initialHeaderImgEl = headerThumb.element();

		// Gallery slide 1 fails and commits first, switching the header thumbnail to /bench-2.jpg.
		galleryFirst.element().dispatchEvent(new Event("error"));

		await expect
			.element(dialog.getByAltText("Bench Press - image 3"))
			.not.toBeInTheDocument();
		await expect
			.element(dialog.getByAltText("Bench Press - image 1"))
			.toHaveAttribute("data-src", "/bench-2.jpg");
		await expect
			.element(dialog.getByAltText("Bench Press - image 2"))
			.toHaveAttribute("data-src", "/bench-3.jpg");
		await expect
			.element(dialog.getByRole("button", { name: "Go to slide 2" }))
			.toBeInTheDocument();
		await expect
			.element(dialog.getByRole("button", { name: "Go to slide 3" }))
			.not.toBeInTheDocument();
		await expect
			.element(headerThumb)
			.toHaveAttribute("data-src", "/bench-2.jpg");

		// A late error event arriving on the previous /bench-1.jpg header <img> node must not taint /bench-2.jpg.
		initialHeaderImgEl.dispatchEvent(new Event("error"));
		await new Promise((resolve) => requestAnimationFrame(resolve));
		await expect
			.element(headerThumb)
			.toHaveAttribute("data-src", "/bench-2.jpg");
		await expect
			.element(dialog.getByAltText("Bench Press - image 1"))
			.toHaveAttribute("data-src", "/bench-2.jpg");

		// Simultaneous errors on both gallery and header for /bench-2.jpg before commit deduplicate cleanly.
		dialog
			.getByAltText("Bench Press - image 1")
			.element()
			.dispatchEvent(new Event("error"));
		headerThumb.element().dispatchEvent(new Event("error"));

		await expect
			.element(dialog.getByAltText("Bench Press - image 2"))
			.not.toBeInTheDocument();
		await expect
			.element(dialog.getByAltText("Bench Press - image 1"))
			.toHaveAttribute("data-src", "/bench-3.jpg");
		await expect
			.element(dialog.getByRole("button", { name: "Previous slide" }))
			.not.toBeInTheDocument();
		await expect
			.element(dialog.getByRole("button", { name: "Next slide" }))
			.not.toBeInTheDocument();
		await expect
			.element(dialog.getByRole("button", { name: "Go to slide 1" }))
			.not.toBeInTheDocument();
		await expect
			.element(dialog.getByRole("img", { name: "Bench Press", exact: true }))
			.toHaveAttribute("data-src", "/bench-3.jpg");

		// Simultaneous errors on both gallery and header for /bench-3.jpg omit the gallery and fall back to <Dumbbell />.
		dialog
			.getByAltText("Bench Press - image 1")
			.element()
			.dispatchEvent(new Event("error"));
		headerThumb.element().dispatchEvent(new Event("error"));

		await expect.element(dialog.getByRole("region")).not.toBeInTheDocument();
		await expect.element(dialog.getByRole("img")).not.toBeInTheDocument();
		expect(
			dialog.element().querySelector("svg.lucide-dumbbell"),
		).not.toBeNull();
	});

	describe("of a built-in exercise", () => {
		const slides = [
			"/catalog-images/pull-up/1.webp?v=aa",
			"/catalog-images/pull-up/2.webp?v=bb",
		];
		const thumbnail = "/catalog-images/pull-up/thumb.webp?v=cc";
		const pullUp = createExerciseDetail({
			id: "pull-up",
			name: "Pull-Up",
			catalogKey: "pull-up",
			imageUrls: slides,
			imageUrl: thumbnail,
		});
		const pullUpRow = createExerciseSummary({
			id: "pull-up",
			name: "Pull-Up",
			catalogKey: "pull-up",
			imageUrl: thumbnail,
		});
		const header = (dialog: ReturnType<typeof page.getByRole>) =>
			dialog.getByRole("img", { name: "Pull-Up", exact: true });
		const slide = (dialog: ReturnType<typeof page.getByRole>, number: number) =>
			dialog.getByAltText(`Pull-Up - image ${number}`);
		const fail = (image: ReturnType<typeof page.getByRole>) =>
			image.element().dispatchEvent(new Event("error"));

		it("shows the thumbnail in the header and the slides only in the gallery", async () => {
			stored["pull-up"] = pullUp;
			const { dialog } = await openDetail(pullUpRow, { signedIn: false });

			await expect
				.element(header(dialog))
				.toHaveAttribute("data-src", thumbnail);
			await expect
				.element(slide(dialog, 1))
				.toHaveAttribute("data-src", slides[0]);
			await expect
				.element(slide(dialog, 2))
				.toHaveAttribute("data-src", slides[1]);
		});

		it("shows the placeholder in the header and the gallery's space without an illustration", async () => {
			stored["pull-up"] = createExerciseDetail({
				id: "pull-up",
				name: "Pull-Up",
				catalogKey: "pull-up",
			});
			const { dialog } = await openDetail(
				{ ...pullUpRow, imageUrl: null },
				{ signedIn: false },
			);

			const placeholders = dialog.getByTestId("exercise-placeholder");
			await expect.element(placeholders.nth(1)).toBeVisible();
			await expect.element(dialog.getByRole("img")).not.toBeInTheDocument();
		});

		it("shows the placeholder where a file fails to load", async () => {
			stored["pull-up"] = pullUp;
			const { dialog } = await openDetail(pullUpRow, { signedIn: false });
			const placeholders = dialog.getByTestId("exercise-placeholder");

			fail(header(dialog));
			await expect.element(header(dialog)).not.toBeInTheDocument();
			await expect.element(placeholders).toBeVisible();

			fail(slide(dialog, 2));
			await expect.element(slide(dialog, 2)).not.toBeInTheDocument();
			await expect.element(placeholders.nth(1)).toBeInTheDocument();
			await expect
				.element(slide(dialog, 1))
				.toHaveAttribute("data-src", slides[0]);
		});

		it("shows the row's thumbnail, and no gallery, until the details load", async () => {
			const { dialog } = await openDetail(pullUpRow, { signedIn: false });

			await expect
				.element(header(dialog))
				.toHaveAttribute("data-src", thumbnail);
			await expect
				.element(dialog.getByTestId("exercise-placeholder"))
				.not.toBeInTheDocument();
		});
	});

	it("opens directly on History and loads history only while it is selected", async () => {
		hooks.useExerciseHistory.mockReturnValue(queryResult.loading());
		const { dialog } = await openDetail(benchRow, { initialView: "history" });
		const history = dialog.getByRole("tab", { name: "History" });
		await expect.element(history).toHaveAttribute("aria-selected", "true");
		await expect
			.element(dialog.getByRole("status", { name: "Loading exercise history" }))
			.toBeVisible();
		expect(hooks.useExerciseHistory).toHaveBeenLastCalledWith("bench", {
			enabled: true,
		});

		await userEvent.click(dialog.getByRole("tab", { name: "Overview" }));
		expect(hooks.useExerciseHistory).toHaveBeenLastCalledWith("bench", {
			enabled: false,
		});
		await expect.element(dialog.getByText("Set your shoulders")).toBeVisible();
	});

	describe("with the history request", () => {
		const loading = page.getByRole("status", {
			name: "Loading exercise history",
		});
		const empty = page.getByText("No workout history yet");

		beforeEach(() => {
			hooks.useExerciseHistory.mockImplementation(useExerciseHistory);
		});

		afterEach(() => {
			onlineManager.setOnline(true);
			vi.unstubAllGlobals();
		});

		it("shows a first load paused offline as loading", async () => {
			const api = stubFetch({
				"/api/exercises/bench/history": succeedWith(noHistory),
			});
			onlineManager.setOnline(false);
			await openDetail(benchRow, { initialView: "history" });

			await expect.element(loading).toBeVisible();
			await expect.element(empty).not.toBeInTheDocument();
			expect(api.calls()).toEqual([]);

			onlineManager.setOnline(true);
			await expect.element(empty).toBeVisible();
			await expect.element(loading).not.toBeInTheDocument();
		});

		it("does not load forever while the request is disabled", async () => {
			hooks.useExerciseHistory.mockImplementation((id) =>
				useExerciseHistory(id, { enabled: false }),
			);
			const { dialog } = await openDetail(benchRow, { initialView: "history" });

			await expect
				.element(dialog.getByRole("tabpanel", { name: "History" }))
				.toBeVisible();
			await expect.element(loading).not.toBeInTheDocument();
		});
	});

	it("keeps the history error and empty states", async () => {
		hooks.useExerciseHistory.mockReturnValue(queryResult.failed());
		const { dialog } = await openDetail(benchRow, { initialView: "history" });
		await expect
			.element(dialog.getByText("Failed to load exercise history"))
			.toBeVisible();
		hooks.useExerciseHistory.mockReturnValue(queryResult.loaded(noHistory));
		await userEvent.click(dialog.getByRole("tab", { name: "Overview" }));
		await userEvent.click(dialog.getByRole("tab", { name: "History" }));
		await expect
			.element(dialog.getByText("No workout history yet"))
			.toBeVisible();
	});

	describe("with a linked exercise", () => {
		const pullUp = { id: "pullup", name: "Pull-up" };
		const band = { id: "band", name: "Band pull-up" };
		const machine = { id: "machine", name: "Machine pull-up" };

		beforeEach(() => {
			stored = {
				pullup: createExerciseDetail({
					...pullUp,
					assistedVersions: [band, { ...machine, archivedAt: new Date() }],
				}),
				band: createExerciseDetail({
					...band,
					loadType: "assisted",
					unassistedVersion: pullUp,
					createdByUserId: "user-1",
				}),
			};
			hooks.useExerciseHistory.mockImplementation(() =>
				queryResult.loaded(noHistory),
			);
		});

		it("lists every assisted version, and labels an archived one, without any history", async () => {
			const { dialog } = await openDetail(
				{ ...pullUp, imageUrl: null },
				{ initialView: "history" },
			);

			await expect
				.element(dialog.getByText("No workout history yet"))
				.toBeVisible();
			const links = dialog.getByRole("region", { name: "Assisted versions" });
			await expect
				.element(links.getByRole("button", { name: "Band pull-up" }))
				.toBeVisible();
			await expect
				.element(
					links.getByRole("button", { name: "Machine pull-up Archived" }),
				)
				.toBeVisible();
		});

		it("opens the other exercise's History, and goes back", async () => {
			const { dialog, opener } = await openDetail({ ...band, imageUrl: null });
			await userEvent.click(dialog.getByRole("tab", { name: "History" }));
			const title = (name: string) =>
				dialog.getByRole("heading", { name, exact: true });
			const back = dialog.getByRole("button", { name: /^Back to/ });
			await expect.element(back).not.toBeInTheDocument();

			await userEvent.click(
				dialog
					.getByRole("region", { name: "Unassisted version" })
					.getByRole("button", { name: "Pull-up" }),
			);

			await expect.element(title("Pull-up")).toHaveFocus();
			await expect
				.element(dialog.getByRole("tab", { name: "History" }))
				.toHaveAttribute("aria-selected", "true");
			expect(hooks.useExerciseHistory).toHaveBeenLastCalledWith("pullup", {
				enabled: true,
			});

			await expect.element(back).toHaveTextContent("Back to Band pull-up");
			await userEvent.click(back);

			await expect.element(title("Band pull-up")).toHaveFocus();
			await expect.element(back).not.toBeInTheDocument();
			await userEvent.keyboard("{Escape}");
			await expect.element(dialog).not.toBeInTheDocument();
			await expect.element(opener).toHaveFocus();
		});

		it("protects unsaved edits of a followed exercise, then still goes back", async () => {
			const { dialog } = await openDetail(
				{ ...pullUp, imageUrl: null },
				{ initialView: "history" },
			);
			await userEvent.click(
				dialog.getByRole("button", { name: "Band pull-up" }),
			);
			await userEvent.click(
				dialog.getByRole("button", { name: "Edit exercise" }),
			);
			const edit = page.getByRole("dialog", { name: "Edit custom exercise" });
			const name = edit.getByRole("textbox", { name: "Name (required)" });
			await name.fill("Purple band pull-up");
			const back = page.getByRole("button", { name: "Back to Pull-up" });
			await expect.element(back).not.toBeInTheDocument();

			await userEvent.keyboard("{Escape}");
			await expect.element(name).toHaveValue("Purple band pull-up");

			await userEvent.click(edit.getByRole("button", { name: "Cancel edits" }));
			await userEvent.click(back);
			await expect
				.element(dialog.getByRole("heading", { name: "Pull-up", exact: true }))
				.toBeVisible();
		});

		it("returns focus to the opener when only the followed exercise is deleted", async () => {
			const onDeleted = vi.fn();
			const { dialog, opener } = await openDetail(
				{ ...pullUp, imageUrl: null },
				{ initialView: "history", onDeleted },
			);
			await userEvent.click(
				dialog.getByRole("button", { name: "Band pull-up" }),
			);
			await userEvent.click(
				dialog.getByRole("button", { name: "Delete", exact: true }),
			);
			await userEvent.click(
				page.getByRole("button", { name: "Delete exercise" }),
			);

			await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
			expect(hooks.remove).toHaveBeenCalledWith("band");
			expect(onDeleted).not.toHaveBeenCalled();
			await expect.element(opener).toHaveFocus();
		});
	});

	it("offers Edit exercise and Delete only on the user's custom exercise", async () => {
		const { dialog } = await openDetail(benchRow);
		await expect
			.element(dialog.getByRole("button", { name: "Edit exercise" }))
			.not.toBeInTheDocument();
		await expect
			.element(dialog.getByRole("button", { name: "Delete" }))
			.not.toBeInTheDocument();
	});

	it("edits in place with existing values visible and returns to the same exercise", async () => {
		const { dialog } = await openDetail(landmineRow);
		await expect.element(dialog.getByText("Custom exercise")).toBeVisible();
		const edit = dialog.getByRole("button", { name: "Edit exercise" });
		await userEvent.click(edit);

		const form = page.getByRole("dialog", { name: "Edit custom exercise" });
		const name = form.getByRole("textbox", { name: "Name (required)" });
		await expect.element(name).toHaveValue("Landmine Press");
		await expect.element(name).toHaveFocus();
		await expect
			.element(form.getByRole("combobox", { name: "Force" }))
			.toHaveTextContent("Push");
		await expect
			.element(form.getByRole("textbox", { name: "Instruction step 1" }))
			.toHaveValue("Brace");

		await name.fill("Half-kneeling landmine press");
		await userEvent.keyboard("{Escape}");
		await expect.element(form).toBeVisible();
		await userEvent.click(form.getByRole("button", { name: "Save changes" }));

		expect(hooks.update).toHaveBeenCalledWith(
			expect.objectContaining({
				id: "landmine",
				name: "Half-kneeling landmine press",
				force: "push",
				primaryMuscleIds: ["shoulders"],
				instructions: ["Brace"],
			}),
		);
		const detail = page.getByRole("dialog", {
			name: "Half-kneeling landmine press",
		});
		await expect.element(detail).toBeVisible();
		await expect
			.element(detail.getByRole("button", { name: "Edit exercise" }))
			.toHaveFocus();
		await expect
			.element(detail.getByText("Changes saved."))
			.toBeInTheDocument();
	});

	it("returns to the detail on Cancel or Cancel edits without saving", async () => {
		const { dialog } = await openDetail(landmineRow);
		await userEvent.click(
			dialog.getByRole("button", { name: "Edit exercise" }),
		);
		const form = page.getByRole("dialog", { name: "Edit custom exercise" });
		await userEvent.click(
			form.getByRole("button", { name: "Cancel", exact: true }),
		);
		await expect
			.element(page.getByRole("button", { name: "Edit exercise" }))
			.toHaveFocus();

		await userEvent.click(page.getByRole("button", { name: "Edit exercise" }));
		await form
			.getByRole("textbox", { name: "Name (required)" })
			.fill("Changed");
		await userEvent.click(form.getByRole("button", { name: "Cancel edits" }));
		await expect
			.element(page.getByRole("dialog", { name: "Landmine Press" }))
			.toBeVisible();
		await expect
			.element(page.getByRole("button", { name: "Edit exercise" }))
			.toHaveFocus();
		expect(hooks.update).not.toHaveBeenCalled();
	});

	it("shows a custom exercise's load type when editing, and saves a change to it", async () => {
		stored.landmine = createExerciseDetail({
			...landmineFields,
			loadType: "assisted",
		});
		const { dialog } = await openDetail(landmineRow);
		await userEvent.click(
			dialog.getByRole("button", { name: "Edit exercise" }),
		);
		const edit = page.getByRole("dialog", { name: "Edit custom exercise" });
		const loadType = edit.getByRole("combobox", { name: "Load type" });
		await expect.element(loadType).toHaveTextContent("Assisted");
		await userEvent.click(loadType);
		await userEvent.click(page.getByRole("option", { name: "External Load" }));
		await userEvent.click(edit.getByRole("button", { name: "Save changes" }));
		expect(hooks.update).toHaveBeenCalledWith(
			expect.objectContaining({ id: "landmine", loadType: "external" }),
		);
	});

	it("requires a named confirmation before deleting and moves focus to a browse control", async () => {
		const onDeleted = vi.fn();
		const { dialog } = await openDetail(landmineRow, { onDeleted });
		await userEvent.click(dialog.getByRole("button", { name: "Delete" }));
		const confirm = page.getByRole("dialog", {
			name: "Delete Landmine Press?",
		});
		await expect
			.element(
				confirm.getByText(
					"This removes Landmine Press from your library and can't be undone. Workouts and routines that already use it keep their sets, history and personal records.",
				),
			)
			.toBeVisible();
		await expect
			.element(confirm.getByRole("button", { name: "Cancel" }))
			.toHaveFocus();
		await userEvent.click(confirm.getByRole("button", { name: "Cancel" }));
		await expect
			.element(page.getByRole("button", { name: "Delete", exact: true }))
			.toHaveFocus();
		expect(hooks.remove).not.toHaveBeenCalled();

		await userEvent.click(
			page.getByRole("button", { name: "Delete", exact: true }),
		);
		await userEvent.click(
			confirm.getByRole("button", { name: "Delete exercise" }),
		);
		expect(hooks.remove).toHaveBeenCalledWith("landmine");
		await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
		expect(onDeleted).toHaveBeenCalledOnce();
		await expect
			.element(page.getByRole("button", { name: "Search" }))
			.toHaveFocus();
		expect(hooks.toast).toHaveBeenCalledWith("Landmine Press deleted");
	});

	it("labels an archived exercise and offers Edit but not Delete", async () => {
		stored.landmine = createExerciseDetail({
			...landmineFields,
			archivedAt: new Date("2026-01-02T00:00:00.000Z"),
		});
		const { dialog } = await openDetail(landmineRow);
		await expect.element(dialog.getByText("Archived exercise")).toBeVisible();
		await expect
			.element(dialog.getByRole("button", { name: "Edit exercise" }))
			.toBeVisible();
		await expect
			.element(dialog.getByRole("button", { name: "Delete" }))
			.not.toBeInTheDocument();
	});

	it("keeps the confirmation open and explains a failed delete", async () => {
		hooks.remove.mockRejectedValue(new Error("Server unavailable"));
		const { dialog } = await openDetail(landmineRow);
		await userEvent.click(dialog.getByRole("button", { name: "Delete" }));
		const confirm = page.getByRole("dialog", {
			name: "Delete Landmine Press?",
		});
		await userEvent.click(
			confirm.getByRole("button", { name: "Delete exercise" }),
		);
		await expect
			.element(
				confirm.getByText(
					"Couldn't delete Landmine Press. Nothing was removed; try again.",
				),
			)
			.toBeVisible();
	});

	it("ignores close requests while the deletion is pending", async () => {
		let finish: () => void = () => undefined;
		hooks.remove.mockReturnValueOnce(
			new Promise<void>((resolve) => {
				finish = resolve;
			}),
		);
		const onDeleted = vi.fn();
		const { dialog } = await openDetail(landmineRow, { onDeleted });
		await userEvent.click(dialog.getByRole("button", { name: "Delete" }));
		const confirm = page.getByRole("dialog", {
			name: "Delete Landmine Press?",
		});
		await userEvent.click(
			confirm.getByRole("button", { name: "Delete exercise" }),
		);
		await expect
			.element(confirm.getByRole("button", { name: "Cancel" }))
			.toBeDisabled();
		await userEvent.click(
			confirm.getByRole("button", { name: /^(Close|Cancel edits)$/ }),
		);
		await expect
			.element(confirm.getByRole("button", { name: "Deleting…" }))
			.toBeVisible();
		finish();
		await vi.waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
	});

	describe("when the exercise request fails", () => {
		const errorText = "Could not load the exercise details.";
		const DETAIL = "/api/exercises/landmine";
		const failure = failWith();
		const notFound = failWith(404);
		const found = succeedWith(landmine);
		let api: ReturnType<typeof stubFetch>;

		beforeEach(() => {
			hooks.useExercise.mockImplementation(useExercise);
			api = stubFetch({ [DETAIL]: failure });
		});

		afterEach(() => {
			focusManager.setFocused(undefined);
			vi.unstubAllGlobals();
		});

		it.each([
			["a signed-in user", true],
			["a guest", false],
		])(
			"shows %s an error with a retry under the exercise's name",
			async (_, signedIn) => {
				const { dialog } = await openDetail(landmineRow, { signedIn });

				await expect.element(dialog.getByText(errorText)).toBeVisible();
				await expect
					.element(
						dialog.getByRole("button", { name: "Retry loading details" }),
					)
					.toBeVisible();
				await expect
					.element(dialog.getByRole("heading", { name: "Landmine Press" }))
					.toBeVisible();
				await expect
					.element(dialog.getByRole("button", { name: "Edit exercise" }))
					.not.toBeInTheDocument();
			},
		);

		it("keeps the History tab working", async () => {
			const { dialog } = await openDetail(landmineRow);
			await expect.element(dialog.getByText(errorText)).toBeVisible();

			await userEvent.click(dialog.getByRole("tab", { name: "History" }));

			expect(hooks.useExerciseHistory).toHaveBeenLastCalledWith("landmine", {
				enabled: true,
			});
			await expect
				.element(dialog.getByRole("tabpanel", { name: "History" }))
				.toBeVisible();
			await expect.element(dialog.getByText(errorText)).not.toBeInTheDocument();
		});

		it("says on History that links are missing, and shows them after a retry", async () => {
			api.answer(
				DETAIL,
				failure,
				succeedWith(
					createExerciseDetail({
						...landmineFields,
						loadType: "assisted",
						unassistedVersion: { id: "press", name: "Press" },
					}),
				),
			);
			const { dialog } = await openDetail(landmineRow, {
				initialView: "history",
			});
			const error = dialog.getByText(
				"Could not load links to related exercises.",
			);
			await expect.element(error).toBeVisible();

			await userEvent.click(
				dialog.getByRole("button", { name: "Retry loading links" }),
			);

			await expect
				.element(dialog.getByRole("button", { name: "Press" }))
				.toBeVisible();
			await expect.element(error).not.toBeInTheDocument();
			const tabpanel = dialog.getByRole("tabpanel", { name: "History" });
			expect(tabpanel.element().contains(document.activeElement)).toBe(true);
		});

		it.each([
			["a signed-in user", true],
			["a guest", false],
		])(
			"shows %s the details after a retry and keeps focus in the dialog",
			async (_, signedIn) => {
				const refetch = holdAnswer();
				api.answer(DETAIL, failure, refetch);
				const { dialog } = await openDetail(landmineRow, { signedIn });
				const retry = dialog.getByRole("button", {
					name: "Retry loading details",
				});

				await userEvent.click(retry);

				await expect.element(retry).toHaveAttribute("aria-disabled", "true");
				await expect.element(retry).toHaveFocus();
				await expect
					.element(dialog.getByText("Loading exercise details…"))
					.toBeVisible();
				refetch.release(found);

				await expect.element(dialog.getByText("Brace")).toBeVisible();
				await expect.element(retry).not.toBeInTheDocument();
				await expect
					.element(dialog.getByText(errorText))
					.not.toBeInTheDocument();
				expect(dialog.element().contains(document.activeElement)).toBe(true);
				expect(document.activeElement).not.toBe(dialog.element());
				const actions = ["Edit exercise", "Delete"];
				for (const name of actions) {
					const action = dialog.getByRole("button", { name });
					if (signedIn) await expect.element(action).toBeVisible();
					else await expect.element(action).not.toBeInTheDocument();
				}
			},
		);

		it("keeps the error and the focused Retry when the retry fails too", async () => {
			const { dialog } = await openDetail(landmineRow);
			const retry = dialog.getByRole("button", {
				name: "Retry loading details",
			});

			await userEvent.click(retry);

			await vi.waitFor(() => expect(api.calls()).toHaveLength(2));
			await expect.element(retry).toHaveAttribute("aria-disabled", "false");
			await expect.element(dialog.getByText(errorText)).toBeVisible();
			await expect.element(retry).toHaveFocus();
		});

		it("drops the error when a retry finds that the exercise no longer exists", async () => {
			api.answer(DETAIL, failure, notFound);
			const { dialog } = await openDetail(landmineRow);
			const retry = dialog.getByRole("button", {
				name: "Retry loading details",
			});

			await userEvent.click(retry);

			await expect.element(retry).not.toBeInTheDocument();
			await expect.element(dialog.getByText(errorText)).not.toBeInTheDocument();
			await expect
				.element(dialog.getByText("Loading exercise details…"))
				.not.toBeInTheDocument();
			expect(dialog.element().contains(document.activeElement)).toBe(true);
		});

		it("shows no error while the first load is under way", async () => {
			const load = holdAnswer();
			api.answer(DETAIL, load);
			const { dialog } = await openDetail(landmineRow);

			await expect.element(dialog).toBeVisible();
			await expect.element(dialog.getByText(errorText)).not.toBeInTheDocument();
			await expect
				.element(dialog.getByRole("button", { name: "Retry loading details" }))
				.not.toBeInTheDocument();
			load.release(found);
			await expect.element(dialog.getByText("Brace")).toBeVisible();
		});

		/** Loads the exercise, then has a background refetch of it fail. */
		async function openThenFailRefetch(
			startTask: (
				dialog: ReturnType<typeof page.getByRole>,
			) => Promise<void> = async () => undefined,
		) {
			api.answer(DETAIL, found, failure);
			const { queryClient, wrapper } = createTestQueryWrapper({
				defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
			});
			const { dialog } = await openDetail(landmineRow, { wrapper });
			await expect.element(dialog.getByText("Brace")).toBeVisible();
			await startTask(dialog);

			regainWindowFocus();

			await vi.waitFor(() =>
				expect(
					queryClient.getQueryState(queryKeys.exercises.detail("landmine"))
						?.errorUpdateCount,
				).toBe(1),
			);
		}

		it("keeps the details on screen when a background refetch fails", async () => {
			await openThenFailRefetch();

			await expect.element(page.getByText("Brace")).toBeVisible();
			await expect.element(page.getByText(errorText)).not.toBeInTheDocument();
			await expect
				.element(page.getByRole("button", { name: "Edit exercise" }))
				.toBeVisible();
		});

		it("does not interrupt an edit when a background refetch fails", async () => {
			const name = page.getByRole("textbox", { name: "Name (required)" });
			await openThenFailRefetch(async (dialog) => {
				await userEvent.click(
					dialog.getByRole("button", { name: "Edit exercise" }),
				);
				await name.fill("Changed");
			});

			await expect.element(name).toHaveValue("Changed");
			await expect.element(name).toHaveFocus();
		});

		it("does not interrupt a deletion when a background refetch fails", async () => {
			hooks.remove.mockReturnValueOnce(new Promise<void>(() => undefined));
			await openThenFailRefetch(async (dialog) => {
				await userEvent.click(dialog.getByRole("button", { name: "Delete" }));
				await userEvent.click(
					page.getByRole("button", { name: "Delete exercise" }),
				);
			});

			await expect
				.element(page.getByRole("button", { name: "Deleting…" }))
				.toBeVisible();
		});
	});
});

describe("ExerciseDetailModal when the session check fails", () => {
	const session = { session: { id: "session-1" }, user: { id: "user-1" } };

	beforeEach(async () => {
		vi.clearAllMocks();
		const { useAuth } = await vi.importActual<
			typeof import("@/components/providers/AuthProvider")
		>("@/components/providers/AuthProvider");
		hooks.auth.mockImplementation(useAuth);
		hooks.useExercise.mockReturnValue(queryResult.loaded(bench));
		hooks.useExerciseHistory.mockReturnValue(queryResult.loaded(noHistory));
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	/** The real provider and auth client, so a retry looks as it does in the app. */
	async function openWithSession(
		answer: FetchAnswer,
		initialView?: "overview" | "history",
	) {
		const api = stubFetch({ "/api/auth/get-session": answer });
		const client = createAuthClient({ baseURL: window.location.origin });
		hooks.authSession.mockImplementation(client.useSession);
		await page.viewport(1280, 800);
		const { wrapper: QueryWrapper } = createTestQueryWrapper();
		await render(<Harness exercise={benchRow} initialView={initialView} />, {
			wrapper: ({ children }) => (
				<AuthProvider>
					<QueryWrapper>{children}</QueryWrapper>
				</AuthProvider>
			),
		});
		await userEvent.click(page.getByRole("button", { name: "Open details" }));
		const dialog = page.getByRole("dialog");
		await expect.element(dialog).toBeVisible();
		return {
			api,
			client,
			dialog,
			message: dialog.getByText("Could not check your session."),
			retry: dialog.getByRole("button", { name: "Retry session check" }),
		};
	}

	const tab = (name: string) => page.getByRole("tab", { name });

	it("says so inside the dialog, with a retry, and keeps the Overview", async () => {
		const { dialog, message, retry } = await openWithSession(failWith());

		await expect.element(message).toBeVisible();
		await expect.element(retry).toBeVisible();
		await expect.element(dialog.getByText("Set your shoulders")).toBeVisible();
		await expect.element(dialog.getByRole("tab")).not.toBeInTheDocument();
	});

	it.each([
		["Overview", "overview"],
		["History", "history"],
	] as const)(
		"shows the signed-in tabs after a retry and moves focus to the %s tab",
		async (name, initialView) => {
			const { api, dialog, message, retry } = await openWithSession(
				failWith(),
				initialView,
			);
			await expect.element(retry).toBeVisible();

			const held = holdAnswer();
			api.answer("/api/auth/get-session", held);
			await userEvent.click(retry);
			await expect
				.element(dialog.getByText("Checking your session…"))
				.toBeVisible();
			await expect.element(retry).toHaveFocus();

			held.release(succeedWith(session));

			await expect.element(tab(name)).toHaveFocus();
			await expect.element(tab(name)).toHaveAttribute("aria-selected", "true");
			await expect.element(retry).not.toBeInTheDocument();
			await expect.element(message).not.toBeInTheDocument();
		},
	);

	it("moves focus to the Overview when a retry finds a guest", async () => {
		const { api, dialog, message, retry } = await openWithSession(failWith());
		await expect.element(retry).toBeVisible();

		api.answer("/api/auth/get-session", succeedWith(null));
		await userEvent.click(retry);

		await expect.element(message).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();
		await expect.element(dialog.getByRole("tab")).not.toBeInTheDocument();
		await vi.waitFor(() =>
			expect(document.activeElement?.textContent).toContain(
				"Set your shoulders",
			),
		);
		expect(document.activeElement).not.toBe(dialog.element());
	});

	it.each([
		["a null session", succeedWith(null)],
		["a 401", failWith(401)],
	])("says nothing to a guest with %s", async (_, answer) => {
		const { client, message, retry } = await openWithSession(answer);
		await vi.waitFor(() =>
			expect(client.$store.atoms.session?.get().isPending).toBe(false),
		);

		await expect.element(message).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();
	});
});
