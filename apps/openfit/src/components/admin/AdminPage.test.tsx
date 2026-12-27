import "@/styles/globals.css";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { AdminPaginationParams } from "@/lib/types";
import { AdminPage } from "./AdminPage";

type Row = Record<string, unknown> & { id: string };
type Result = {
	data?: { items: Row[]; total: number; page: number; pageSize: number };
	isLoading: boolean;
	isError: boolean;
	isSuccess: boolean;
	isFetching: boolean;
	isPlaceholderData: boolean;
	dataUpdatedAt: number;
	errorUpdateCount: number;
	refetch: () => Promise<{ isSuccess: boolean }>;
};

const hooks = vi.hoisted(() => ({
	exercises: vi.fn(),
	users: vi.fn(),
	lookups: vi.fn(),
	deleteExercise: vi.fn(),
	createLookup: vi.fn(),
	updateLookup: vi.fn(),
	deleteLookup: vi.fn(),
	updateRole: vi.fn(),
}));

vi.mock("@/hooks", () => ({
	useAdminExercisesPaginated: (params: AdminPaginationParams) =>
		hooks.exercises(params),
	useAdminUsersPaginated: (params: AdminPaginationParams) =>
		hooks.users(params),
	useAdminLookupPaginated: (type: string, params: AdminPaginationParams) =>
		hooks.lookups(type, params),
	useAdminDeleteExercise: () => ({ mutateAsync: hooks.deleteExercise }),
	useCreateLookup: () => ({ mutateAsync: hooks.createLookup }),
	useUpdateLookup: () => ({ mutateAsync: hooks.updateLookup }),
	useDeleteLookup: () => ({ mutateAsync: hooks.deleteLookup }),
	useUpdateUserRole: () => ({ mutateAsync: hooks.updateRole }),
	useAdminCreateExercise: () => ({ mutateAsync: vi.fn() }),
	useAdminUpdateExercise: () => ({ mutateAsync: vi.fn() }),
	useUploadFile: () => ({ mutateAsync: vi.fn() }),
	useAdminEquipment: () => ({ data: [] }),
	useAdminCategories: () => ({ data: [] }),
	useAdminMuscleGroups: () => ({ data: [] }),
}));

const exercises: Row[] = [
	{
		id: "bench",
		name: "Barbell Bench Press",
		level: "intermediate",
		category: { id: "strength", name: "Strength" },
		equipment: { id: "barbell", name: "Barbell" },
		primaryMuscles: [
			{ id: "chest", name: "Chest" },
			{ id: "triceps", name: "Triceps" },
		],
		secondaryMuscles: [],
	},
	{
		id: "walk",
		name: "Walk",
		level: "beginner",
		category: { id: "cardio", name: "Cardio" },
		equipment: undefined,
		primaryMuscles: [],
		secondaryMuscles: [],
		categoryId: "cardio",
		primaryMuscleIds: [],
		secondaryMuscleIds: [],
		instructions: [],
		imageUrls: [],
	},
];

function result(items: Row[], total = items.length): Result {
	return {
		data: { items, total, page: 1, pageSize: 10 },
		isLoading: false,
		isError: false,
		isSuccess: true,
		isFetching: false,
		isPlaceholderData: false,
		dataUpdatedAt: 1,
		errorUpdateCount: 0,
		refetch: vi.fn(),
	};
}

describe("Admin ledger", () => {
	beforeEach(async () => {
		vi.clearAllMocks();
		await page.viewport(1280, 800);
		hooks.exercises.mockReturnValue(result(exercises));
		hooks.users.mockReturnValue(result([]));
		hooks.lookups.mockReturnValue(result([]));
	});

	afterEach(async () => {
		await page.viewport(1280, 800);
	});

	it("lists exercises in a table with column headers and record-specific actions", async () => {
		const screen = await render(<AdminPage />);
		const table = screen.getByRole("table", { name: "Exercises" });

		for (const header of [
			"Name",
			"Level",
			"Category",
			"Equipment",
			"Primary muscles",
			"Actions",
		]) {
			await expect
				.element(table.getByRole("columnheader", { name: header }))
				.toBeVisible();
		}
		const bench = table.getByRole("row", { name: /Barbell Bench Press/ });
		await expect
			.element(bench.getByRole("rowheader", { name: "Barbell Bench Press" }))
			.toBeVisible();
		await expect.element(bench.getByText("intermediate")).toBeVisible();
		await expect.element(bench.getByText("Chest, Triceps")).toBeVisible();
		await expect
			.element(
				bench.getByRole("button", {
					name: "Edit exercise Barbell Bench Press",
				}),
			)
			.toHaveTextContent("Edit");
		await expect
			.element(
				bench.getByRole("button", {
					name: "More actions for Barbell Bench Press",
				}),
			)
			.toBeVisible();
		await expect
			.element(screen.getByRole("button", { name: "Add exercise" }))
			.toBeVisible();
	});

	it("shows divided touch rows with labeled metadata and reachable actions on a phone", async () => {
		await page.viewport(320, 640);
		hooks.users.mockReturnValue(
			result([
				{
					id: "long",
					email: "jamie.north.longaddress@traininggroup.example.test",
					role: "USER",
				},
			]),
		);
		const screen = await render(<AdminPage />);

		await expect
			.element(screen.getByRole("combobox", { name: "Collection" }))
			.toHaveTextContent("Exercises");
		const list = screen.getByRole("list", { name: "Exercises" });
		const bench = list.getByRole("listitem").filter({
			hasText: "Barbell Bench Press",
		});
		await expect.element(bench).toBeVisible();
		expect(
			bench
				.getByRole("term")
				.elements()
				.map((term) => term.textContent),
		).toEqual(["Level", "Category", "Equipment", "Primary muscles"]);
		expect(
			bench
				.getByRole("definition")
				.elements()
				.map((value) => value.textContent),
		).toEqual(["intermediate", "Strength", "Barbell", "Chest, Triceps"]);
		await expect
			.element(screen.getByRole("table", { name: "Exercises" }))
			.not.toBeInTheDocument();
		// Walk has no equipment or primary muscles; touch rows omit them.
		expect(
			list
				.getByRole("listitem")
				.filter({ hasText: "Walk" })
				.getByRole("term")
				.elements()
				.map((term) => term.textContent),
		).toEqual(["Level", "Category"]);

		for (const name of [
			"Edit exercise Barbell Bench Press",
			"More actions for Barbell Bench Press",
		]) {
			const box = bench.getByRole("button", { name }).element();
			const rect = box.getBoundingClientRect();
			expect(rect.width).toBeGreaterThanOrEqual(44);
			expect(rect.height).toBeGreaterThanOrEqual(44);
			expect(rect.right).toBeLessThanOrEqual(320);
		}

		await userEvent.click(screen.getByRole("combobox", { name: "Collection" }));
		await userEvent.click(screen.getByRole("option", { name: "Weight Units" }));
		await expect
			.element(screen.getByRole("heading", { name: "Weight Units", level: 2 }))
			.toBeVisible();
		expect(hooks.lookups).toHaveBeenLastCalledWith("weightUnits", {
			page: 1,
			pageSize: 10,
			search: undefined,
		});

		await userEvent.click(screen.getByRole("tab", { name: "Users" }));
		const users = screen.getByRole("list", { name: "Users" });
		await expect
			.element(
				users.getByRole("button", {
					name: "Edit role for jamie.north.longaddress@traininggroup.example.test",
				}),
			)
			.toHaveTextContent("Edit role");
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
	});

	it("validates a lookup edit inline, keeps the draft after a failed save and returns focus to Edit", async () => {
		hooks.lookups.mockReturnValue(
			result([
				{ id: "bench", name: "Adjustable Bench" },
				{ id: "rope", name: "Jump Rope" },
			]),
		);
		hooks.updateLookup
			.mockRejectedValueOnce(new Error("Failed to update lookup"))
			.mockResolvedValueOnce({ success: true });
		const screen = await render(<AdminPage />);
		await userEvent.click(screen.getByRole("tab", { name: "Equipment" }));
		const edit = screen.getByRole("button", {
			name: "Edit equipment Adjustable Bench",
		});
		await userEvent.click(edit);

		const dialog = screen.getByRole("dialog", { name: "Edit equipment" });
		const name = dialog.getByRole("textbox", { name: "Name" });
		await expect.element(name).toHaveValue("Adjustable Bench");
		await userEvent.clear(name);
		await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
		await expect.element(name).toHaveAttribute("aria-invalid", "true");
		await expect
			.element(name)
			.toHaveAccessibleDescription("Equipment name is required");
		await expect.element(name).toHaveFocus();
		expect(hooks.updateLookup).not.toHaveBeenCalled();

		await userEvent.type(name, "Flat Bench");
		await userEvent.keyboard("{Escape}");
		await expect.element(dialog).toBeVisible();
		await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
		await expect
			.element(dialog.getByText("Failed to update lookup"))
			.toBeVisible();
		await expect.element(name).toHaveValue("Flat Bench");

		await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
		await expect.element(dialog).not.toBeInTheDocument();
		expect(hooks.updateLookup).toHaveBeenLastCalledWith({
			id: "bench",
			type: "equipment",
			name: "Flat Bench",
		});
		await expect.element(edit).toHaveFocus();
	});

	it("adds a lookup from the collection heading", async () => {
		hooks.createLookup.mockResolvedValue({ id: "new" });
		const screen = await render(<AdminPage />);
		await userEvent.click(screen.getByRole("tab", { name: "Muscles" }));
		await expect
			.element(screen.getByRole("heading", { name: "Muscle Groups" }))
			.toBeVisible();
		await expect
			.element(screen.getByText("No muscle groups yet."))
			.toBeVisible();
		const add = screen.getByRole("button", { name: "Add muscle group" });
		await userEvent.click(add);
		const dialog = screen.getByRole("dialog", { name: "Add muscle group" });
		await userEvent.fill(
			dialog.getByRole("textbox", { name: "Name" }),
			" Calves ",
		);
		await userEvent.click(
			dialog.getByRole("button", { name: "Add muscle group" }),
		);
		await expect.element(dialog).not.toBeInTheDocument();
		expect(hooks.createLookup).toHaveBeenCalledWith({
			type: "muscleGroups",
			name: "Calves",
		});
		await expect.element(add).toHaveFocus();
	});

	it("keeps the draft and says so when adding a lookup fails", async () => {
		hooks.createLookup.mockRejectedValueOnce(
			new Error("Failed to create lookup"),
		);
		const screen = await render(<AdminPage />);
		await userEvent.click(screen.getByRole("tab", { name: "Muscles" }));
		await userEvent.click(
			screen.getByRole("button", { name: "Add muscle group" }),
		);
		const dialog = screen.getByRole("dialog", { name: "Add muscle group" });
		const name = dialog.getByRole("textbox", { name: "Name" });
		await userEvent.fill(name, "Calves");
		await userEvent.click(
			dialog.getByRole("button", { name: "Add muscle group" }),
		);
		await expect
			.element(dialog.getByText("Failed to create lookup"))
			.toBeVisible();
		await expect.element(name).toHaveValue("Calves");
	});

	it("confirms deletion by name, starting on Cancel, and recovers from a failure", async () => {
		hooks.deleteExercise
			.mockRejectedValueOnce(new Error("Failed to delete exercise"))
			.mockResolvedValueOnce({ success: true });
		const screen = await render(<AdminPage />);
		const more = screen.getByRole("button", {
			name: "More actions for Barbell Bench Press",
		});
		await userEvent.click(more);
		await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));

		const dialog = screen.getByRole("alertdialog", {
			name: "Delete exercise?",
		});
		await expect
			.element(dialog)
			.toHaveAccessibleDescription(
				"“Barbell Bench Press” will be permanently removed. If workouts or routines use it, it is archived instead and their sets are kept. This action cannot be undone.",
			);
		const cancel = dialog.getByRole("button", { name: "Cancel" });
		await expect.element(cancel).toHaveFocus();
		await userEvent.click(cancel);
		await expect.element(dialog).not.toBeInTheDocument();
		await expect.element(more).toHaveFocus();
		expect(hooks.deleteExercise).not.toHaveBeenCalled();

		await userEvent.click(more);
		await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
		const commit = dialog.getByRole("button", { name: "Delete exercise" });
		await userEvent.click(commit);
		await expect
			.element(dialog.getByText("Failed to delete exercise"))
			.toBeVisible();
		await expect
			.element(dialog)
			.toHaveAccessibleDescription(/Barbell Bench Press/);
		await userEvent.click(commit);
		await expect.element(dialog).not.toBeInTheDocument();
		expect(hooks.deleteExercise).toHaveBeenCalledTimes(2);
		expect(hooks.deleteExercise).toHaveBeenLastCalledWith("bench");
		await expect
			.element(screen.getByRole("heading", { name: "Exercises", level: 2 }))
			.toHaveFocus();
	});

	it("labels an archived exercise and offers Edit but not Delete", async () => {
		hooks.exercises.mockReturnValue(
			result([{ ...exercises[0], archived: true }, exercises[1]]),
		);
		const screen = await render(<AdminPage />);
		const table = screen.getByRole("table", { name: "Exercises" });
		const bench = table.getByRole("row", { name: /Barbell Bench Press/ });
		await expect.element(bench.getByText("Archived")).toBeVisible();
		await expect
			.element(
				bench.getByRole("button", {
					name: "Edit exercise Barbell Bench Press",
				}),
			)
			.toBeVisible();
		await expect
			.element(bench.getByRole("button", { name: /More actions/ }))
			.not.toBeInTheDocument();
		await expect
			.element(table.getByRole("row", { name: /Walk/ }).getByText("Archived"))
			.not.toBeInTheDocument();
	});

	it("keeps Users to a direct Edit role with a labeled role choice", async () => {
		hooks.users.mockReturnValue(
			result([
				{ id: "u1", email: "coach@example.com", role: "USER" },
				{ id: "u2", email: "admin@example.com", role: "ADMIN" },
			]),
		);
		hooks.updateRole.mockResolvedValue({});
		const screen = await render(<AdminPage />);
		await userEvent.click(screen.getByRole("tab", { name: "Users" }));
		const table = screen.getByRole("table", { name: "Users" });
		await expect
			.element(table.getByRole("columnheader", { name: "Email" }))
			.toBeVisible();
		await expect
			.element(table.getByRole("columnheader", { name: "Role" }))
			.toBeVisible();
		await expect
			.element(
				table
					.getByRole("row", { name: /admin@example\.com/ })
					.getByText("Admin", { exact: true }),
			)
			.toBeVisible();
		await expect
			.element(screen.getByRole("button", { name: /More actions/ }))
			.not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: /^Add/ }))
			.not.toBeInTheDocument();

		const edit = table.getByRole("button", {
			name: "Edit role for coach@example.com",
		});
		await userEvent.click(edit);
		const dialog = screen.getByRole("dialog", { name: "Edit role" });
		const save = dialog.getByRole("button", { name: "Save changes" });
		await expect.element(save).toBeDisabled();
		await userEvent.click(dialog.getByRole("combobox", { name: "Role" }));
		await userEvent.click(screen.getByRole("option", { name: "Admin" }));
		await userEvent.click(save);
		await expect.element(dialog).not.toBeInTheDocument();
		expect(hooks.updateRole).toHaveBeenCalledWith({ id: "u1", role: "ADMIN" });
		await expect.element(edit).toHaveFocus();
	});

	it("distinguishes loading, request failure, no matches and an empty collection", async () => {
		const refetch = vi.fn(async () => ({ isSuccess: false }));
		const pending: Result = {
			...result([]),
			data: undefined,
			isLoading: true,
			isSuccess: false,
			dataUpdatedAt: 0,
			refetch,
		};
		hooks.exercises.mockReturnValue(pending);
		const screen = await render(<AdminPage />);
		await expect
			.element(
				screen.getByRole("status").filter({ hasText: "Loading exercises…" }),
			)
			.toBeVisible();

		hooks.exercises.mockReturnValue({
			...pending,
			isLoading: false,
			isError: true,
			errorUpdateCount: 1,
		});
		await screen.rerender(<AdminPage />);
		await expect
			.element(
				screen.getByText("Couldn’t load exercises. Your search is unchanged."),
			)
			.toBeVisible();
		await userEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(refetch).toHaveBeenCalledTimes(1);
		await expect
			.element(screen.getByRole("navigation", { name: "Exercises pages" }))
			.not.toBeInTheDocument();

		hooks.exercises.mockReturnValue(result([]));
		await screen.rerender(<AdminPage />);
		await expect.element(screen.getByText("No exercises yet.")).toBeVisible();

		const search = screen.getByRole("searchbox", { name: "Search exercises" });
		await userEvent.fill(search, "zzz");
		await expect
			.element(screen.getByText("No exercises match “zzz”."))
			.toBeVisible();
		await userEvent.click(screen.getByRole("button", { name: "Clear search" }));
		await expect.element(search).toHaveValue("");
		await expect.element(search).toHaveFocus();
		await expect.element(screen.getByText("No exercises yet.")).toBeVisible();
	});

	it("keeps search, page size and direct page navigation, returning to page one on new criteria", async () => {
		hooks.exercises.mockImplementation((params: AdminPaginationParams) => ({
			...result(exercises, 45),
			data: {
				items: exercises,
				total: 45,
				page: params.page,
				pageSize: params.pageSize,
			},
		}));
		const screen = await render(<AdminPage />);
		const pages = screen.getByRole("navigation", { name: "Exercises pages" });
		await expect.element(pages.getByText("Showing 1–10 of 45")).toBeVisible();
		await expect
			.element(pages.getByRole("button", { name: "Previous page" }))
			.toBeDisabled();

		await userEvent.click(pages.getByRole("button", { name: "Next page" }));
		await expect.element(pages.getByText("Showing 11–20 of 45")).toBeVisible();
		await userEvent.click(pages.getByRole("combobox", { name: "Page" }));
		await userEvent.click(screen.getByRole("option", { name: "5 of 5" }));
		await expect.element(pages.getByText("Showing 41–45 of 45")).toBeVisible();
		await expect
			.element(pages.getByRole("button", { name: "Next page" }))
			.toBeDisabled();
		await userEvent.click(pages.getByRole("button", { name: "Previous page" }));
		await expect.element(pages.getByText("Showing 31–40 of 45")).toBeVisible();

		await userEvent.click(
			screen.getByRole("combobox", { name: "Rows per page" }),
		);
		await userEvent.click(screen.getByRole("option", { name: "20" }));
		await expect.element(pages.getByText("Showing 1–20 of 45")).toBeVisible();
		expect(hooks.exercises).toHaveBeenLastCalledWith({
			page: 1,
			pageSize: 20,
			search: undefined,
		});

		await userEvent.click(pages.getByRole("button", { name: "Next page" }));
		await userEvent.fill(
			screen.getByRole("searchbox", { name: "Search exercises" }),
			"press",
		);
		expect(hooks.exercises).toHaveBeenLastCalledWith({
			page: 1,
			pageSize: 20,
			search: "press",
		});
	});

	it("returns to the last available page when the current page empties", async () => {
		let total = 41;
		hooks.exercises.mockImplementation((params: AdminPaginationParams) => ({
			...result(params.page > Math.ceil(total / 10) ? [] : exercises, total),
		}));
		const screen = await render(<AdminPage />);
		const pages = screen.getByRole("navigation", { name: "Exercises pages" });
		await userEvent.click(pages.getByRole("combobox", { name: "Page" }));
		await userEvent.click(screen.getByRole("option", { name: "5 of 5" }));
		await expect.element(pages.getByText("Showing 41–41 of 41")).toBeVisible();

		total = 40;
		await screen.rerender(<AdminPage />);
		await expect.element(pages.getByText("Showing 31–40 of 40")).toBeVisible();
		expect(hooks.exercises).toHaveBeenLastCalledWith({
			page: 4,
			pageSize: 10,
			search: undefined,
		});
	});

	it("switches between every shared collection from the sidebar", async () => {
		const screen = await render(<AdminPage />);
		const types = screen.getByRole("tablist", { name: "Shared entity types" });
		for (const [tab, heading, type] of [
			["Equipment", "Equipment", "equipment"],
			["Muscles", "Muscle Groups", "muscleGroups"],
			["Categories", "Categories", "categories"],
			["Weight Units", "Weight Units", "weightUnits"],
			["Rep Units", "Repetition Units", "repetitionUnits"],
			["Exercises", "Exercises", undefined],
		] as const) {
			await userEvent.click(types.getByRole("tab", { name: tab }));
			await expect
				.element(screen.getByRole("heading", { name: heading, level: 2 }))
				.toBeVisible();
			if (type) {
				expect(hooks.lookups).toHaveBeenLastCalledWith(type, {
					page: 1,
					pageSize: 10,
					search: undefined,
				});
			}
		}
	});

	it("opens the unchanged exercise form from Add exercise and Edit, returning focus to each", async () => {
		const screen = await render(<AdminPage />);
		const add = screen.getByRole("button", { name: "Add exercise" });
		await userEvent.click(add);
		const create = screen.getByRole("dialog", { name: "Add Exercise" });
		await userEvent.click(create.getByRole("button", { name: "Cancel" }));
		await expect.element(create).not.toBeInTheDocument();
		await expect.element(add).toHaveFocus();

		const edit = screen
			.getByRole("table", { name: "Exercises" })
			.getByRole("button", { name: "Edit exercise Walk" });
		await userEvent.click(edit);
		const form = screen.getByRole("dialog", { name: "Edit Exercise" });
		await expect.element(form.getByLabelText("Name *")).toHaveValue("Walk");
		await userEvent.click(form.getByRole("button", { name: "Cancel" }));
		await expect.element(form).not.toBeInTheDocument();
		await expect.element(edit).toHaveFocus();
	});

	it("deletes a lookup after confirmation and keeps focus in the collection", async () => {
		hooks.lookups.mockReturnValue(result([{ id: "kg", name: "kg" }]));
		hooks.deleteLookup.mockResolvedValue({ success: true });
		const screen = await render(<AdminPage />);
		await userEvent.click(screen.getByRole("tab", { name: "Weight Units" }));
		const more = screen.getByRole("button", { name: "More actions for kg" });
		await userEvent.click(more);
		await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
		const dialog = screen.getByRole("alertdialog", {
			name: "Delete weight unit?",
		});
		await userEvent.keyboard("{Escape}");
		await expect.element(dialog).not.toBeInTheDocument();
		await expect.element(more).toHaveFocus();
		expect(hooks.deleteLookup).not.toHaveBeenCalled();

		await userEvent.click(more);
		await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
		await userEvent.click(
			dialog.getByRole("button", { name: "Delete weight unit" }),
		);
		await expect.element(dialog).not.toBeInTheDocument();
		expect(hooks.deleteLookup).toHaveBeenCalledWith({
			id: "kg",
			type: "weightUnits",
		});
		await expect
			.element(screen.getByRole("heading", { name: "Weight Units", level: 2 }))
			.toHaveFocus();
	});
});
