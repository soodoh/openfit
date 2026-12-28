import "@/styles/globals.css";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { AdminPaginationParams } from "@/lib/types";
import { createAdminExercise } from "@/test/fixtures";
import { queryResult } from "@/test/query-result";
import { AdminPage } from "./AdminPage";

type Hooks = typeof import("@/hooks");

const hooks = vi.hoisted(() => ({
	useAdminExercisesPaginated: vi.fn<Hooks["useAdminExercisesPaginated"]>(),
	useAdminUsersPaginated: vi.fn<Hooks["useAdminUsersPaginated"]>(),
	useAdminLookupPaginated: vi.fn<Hooks["useAdminLookupPaginated"]>(),
	deleteExercise: vi.fn(),
	createLookup: vi.fn(),
	updateLookup: vi.fn(),
	deleteLookup: vi.fn(),
	updateRole: vi.fn(),
}));

vi.mock("@/hooks", () => ({
	useAdminExercisesPaginated: hooks.useAdminExercisesPaginated,
	useAdminUsersPaginated: hooks.useAdminUsersPaginated,
	useAdminLookupPaginated: hooks.useAdminLookupPaginated,
	useAdminDeleteExercise: () => ({ mutateAsync: hooks.deleteExercise }),
	useCreateLookup: () => ({ mutateAsync: hooks.createLookup }),
	useUpdateLookup: () => ({ mutateAsync: hooks.updateLookup }),
	useDeleteLookup: () => ({ mutateAsync: hooks.deleteLookup }),
	useUpdateUserRole: () => ({ mutateAsync: hooks.updateRole }),
	useAdminCreateExercise: () => ({ mutateAsync: vi.fn() }),
	useAdminUpdateExercise: () => ({ mutateAsync: vi.fn() }),
	useUploadFile: () => ({ mutateAsync: vi.fn() }),
	useAdminEquipment: () => queryResult.loaded([]),
	useAdminCategories: () => queryResult.loaded([]),
	useAdminMuscleGroups: () => queryResult.loaded([]),
}));

const exercises = [
	createAdminExercise({
		id: "bench",
		name: "Barbell Bench Press",
		level: "intermediate",
		categoryId: "Strength",
		equipmentId: "Barbell",
		primaryMuscleIds: ["Chest", "Triceps"],
	}),
	createAdminExercise({
		id: "walk",
		name: "Walk",
		level: "beginner",
		categoryId: "Cardio",
		equipmentId: null,
		primaryMuscleIds: [],
	}),
];

/** A lookup an administrator added. */
function ownLookup(id: string, name: string) {
	return { id, name, builtIn: false, retired: false };
}

function result<Row>(
	items: Row[],
	total = items.length,
	{ page, pageSize }: AdminPaginationParams = { page: 1, pageSize: 10 },
) {
	return queryResult.loaded({ items, total, page, pageSize });
}

describe("Admin ledger", () => {
	beforeEach(async () => {
		vi.clearAllMocks();
		await page.viewport(1280, 800);
		hooks.useAdminExercisesPaginated.mockReturnValue(result(exercises));
		hooks.useAdminUsersPaginated.mockReturnValue(result([]));
		hooks.useAdminLookupPaginated.mockReturnValue(result([]));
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
		hooks.useAdminUsersPaginated.mockReturnValue(
			result([
				{
					id: "long",
					userId: "long",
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
		expect(hooks.useAdminLookupPaginated).toHaveBeenLastCalledWith(
			"weightUnits",
			{
				page: 1,
				pageSize: 10,
				search: undefined,
			},
		);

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
		hooks.useAdminLookupPaginated.mockReturnValue(
			result([
				ownLookup("bench", "Adjustable Bench"),
				ownLookup("rope", "Jump Rope"),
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

	it.each([
		{ state: "removed", removed: true, retired: false, badges: ["Removed"] },
		{ state: "retired", removed: false, retired: true, badges: ["Retired"] },
		{
			state: "removed and retired",
			removed: true,
			retired: true,
			badges: ["Removed", "Retired"],
		},
	])(
		"labels a $state exercise and offers Edit but not Delete",
		async ({ removed, retired, badges }) => {
			hooks.useAdminExercisesPaginated.mockReturnValue(
				result([{ ...exercises[0], removed, retired }, exercises[1]]),
			);
			const screen = await render(<AdminPage />);
			const table = screen.getByRole("table", { name: "Exercises" });
			const bench = table.getByRole("row", { name: /Barbell Bench Press/ });
			const walk = table.getByRole("row", { name: /Walk/ });
			for (const badge of ["Removed", "Retired"]) {
				const label = bench.getByText(badge, { exact: true });
				if (badges.includes(badge)) {
					await expect.element(label).toBeVisible();
				} else {
					await expect.element(label).not.toBeInTheDocument();
				}
				await expect
					.element(walk.getByText(badge, { exact: true }))
					.not.toBeInTheDocument();
			}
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
		},
	);

	it("says that deleting a built-in exercise archives it", async () => {
		hooks.useAdminExercisesPaginated.mockReturnValue(
			result([{ ...exercises[0], builtIn: true }]),
		);
		const screen = await render(<AdminPage />);
		await userEvent.click(
			screen.getByRole("button", {
				name: "More actions for Barbell Bench Press",
			}),
		);
		await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));

		await expect
			.element(screen.getByRole("alertdialog", { name: "Delete exercise?" }))
			.toHaveAccessibleDescription(
				"“Barbell Bench Press” is built in, so it is archived rather than deleted. It is hidden from browsing and selection, and its images, details and logged sets are kept. This action cannot be undone.",
			);
	});

	it("keeps Users to a direct Edit role with a labeled role choice", async () => {
		hooks.useAdminUsersPaginated.mockReturnValue(
			result([
				{ id: "u1", userId: "u1", email: "coach@example.com", role: "USER" },
				{ id: "u2", userId: "u2", email: "admin@example.com", role: "ADMIN" },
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
		hooks.useAdminExercisesPaginated.mockReturnValue(queryResult.loading());
		const screen = await render(<AdminPage />);
		await expect
			.element(
				screen.getByRole("status").filter({ hasText: "Loading exercises…" }),
			)
			.toBeVisible();

		const failed = queryResult.failed();
		hooks.useAdminExercisesPaginated.mockReturnValue(failed);
		await screen.rerender(<AdminPage />);
		await expect
			.element(
				screen.getByText("Couldn’t load exercises. Your search is unchanged."),
			)
			.toBeVisible();
		await userEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(failed.refetch).toHaveBeenCalledTimes(1);
		await expect
			.element(screen.getByRole("navigation", { name: "Exercises pages" }))
			.not.toBeInTheDocument();

		hooks.useAdminExercisesPaginated.mockReturnValue(result([]));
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
		hooks.useAdminExercisesPaginated.mockImplementation((params) =>
			result(exercises, 45, params),
		);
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
		expect(hooks.useAdminExercisesPaginated).toHaveBeenLastCalledWith({
			page: 1,
			pageSize: 20,
			search: undefined,
		});

		await userEvent.click(pages.getByRole("button", { name: "Next page" }));
		await userEvent.fill(
			screen.getByRole("searchbox", { name: "Search exercises" }),
			"press",
		);
		expect(hooks.useAdminExercisesPaginated).toHaveBeenLastCalledWith({
			page: 1,
			pageSize: 20,
			search: "press",
		});
	});

	it("returns to the last available page when the current page empties", async () => {
		let total = 41;
		hooks.useAdminExercisesPaginated.mockImplementation((params) =>
			result(params.page > Math.ceil(total / 10) ? [] : exercises, total),
		);
		const screen = await render(<AdminPage />);
		const pages = screen.getByRole("navigation", { name: "Exercises pages" });
		await userEvent.click(pages.getByRole("combobox", { name: "Page" }));
		await userEvent.click(screen.getByRole("option", { name: "5 of 5" }));
		await expect.element(pages.getByText("Showing 41–41 of 41")).toBeVisible();

		total = 40;
		await screen.rerender(<AdminPage />);
		await expect.element(pages.getByText("Showing 31–40 of 40")).toBeVisible();
		expect(hooks.useAdminExercisesPaginated).toHaveBeenLastCalledWith({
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
				expect(hooks.useAdminLookupPaginated).toHaveBeenLastCalledWith(type, {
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
		hooks.useAdminLookupPaginated.mockReturnValue(
			result([ownLookup("kg", "kg")]),
		);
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

	it("marks a built-in lookup and offers no Edit or Delete for it", async () => {
		hooks.useAdminLookupPaginated.mockReturnValue(
			result([
				{ ...ownLookup("barbell", "Barbell"), builtIn: true },
				ownLookup("sandbag", "Sandbag"),
			]),
		);
		const screen = await render(<AdminPage />);
		await userEvent.click(screen.getByRole("tab", { name: "Equipment" }));
		const table = screen.getByRole("table", { name: "Equipment" });
		const builtIn = table.getByRole("row", { name: /Barbell/ });
		const own = table.getByRole("row", { name: /Sandbag/ });

		await expect.element(builtIn.getByText("Built-in")).toBeVisible();
		await expect.element(builtIn.getByRole("button")).not.toBeInTheDocument();
		await expect.element(own.getByText("Built-in")).not.toBeInTheDocument();
		await expect
			.element(own.getByRole("button", { name: "Edit equipment Sandbag" }))
			.toBeVisible();
		await expect
			.element(own.getByRole("button", { name: "More actions for Sandbag" }))
			.toBeVisible();
	});
});
