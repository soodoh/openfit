import "@/styles/globals.css";
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { queryKeys } from "@/lib/query-keys";
import { failWith, holdAnswer, stubFetch, succeedWith } from "@/test/fetch";
import { createExerciseDetail, createExerciseSummary } from "@/test/fixtures";
import { createTestQueryClient } from "@/test/query-client";
import { CustomExerciseModal } from "./CustomExerciseModal";
import { ExerciseForm } from "./ExerciseForm";

const hooks = vi.hoisted(() => ({
	create: vi.fn(),
	update: vi.fn(),
	toast: vi.fn(),
}));

// The option lists are the real queries, over a stubbed fetch.
vi.mock("@/hooks", async () => ({
	...(await import("@/hooks/queries/use-lookups")),
	...(await import("@/hooks/queries/use-exercises")),
	useCreateUserExercise: () => ({ mutateAsync: hooks.create }),
	useUpdateUserExercise: () => ({ mutateAsync: hooks.update }),
}));

vi.mock("@/lib/toast", () => ({
	toast: { success: hooks.toast, error: vi.fn() },
}));

type LookupList = "categories" | "equipment" | "muscle-groups";

const options: Record<LookupList, Array<{ id: string; name: string }>> = {
	categories: [
		{ id: "strength", name: "strength" },
		{ id: "stretching", name: "stretching" },
	],
	equipment: [{ id: "landmine", name: "landmine" }],
	"muscle-groups": [
		{ id: "shoulders", name: "shoulders" },
		{ id: "triceps", name: "triceps" },
	],
};

const listPath = (list: LookupList) => `/api/lookups/${list}`;

let api: ReturnType<typeof stubFetch>;
let client: QueryClient;

/** Has later requests for these option lists succeed. */
function serve(...lists: LookupList[]) {
	for (const list of lists) {
		api.answer(listPath(list), succeedWith(options[list]));
	}
}

/** Has later requests for these option lists fail. */
function fail(...lists: LookupList[]) {
	for (const list of lists) api.answer(listPath(list), failWith());
}

function Harness() {
	const [open, setOpen] = useState(false);
	return (
		<>
			<button type="button" onClick={() => setOpen(true)}>
				New exercise
			</button>
			<CustomExerciseModal open={open} onClose={() => setOpen(false)} />
		</>
	);
}

async function renderWithClient(ui: React.ReactNode) {
	await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

async function openForm() {
	await page.viewport(1280, 800);
	await renderWithClient(<Harness />);
	const trigger = page.getByRole("button", { name: "New exercise" });
	await userEvent.click(trigger);
	const dialog = page.getByRole("dialog", { name: "New custom exercise" });
	await expect.element(dialog).toBeVisible();
	return { dialog, trigger };
}

describe("CustomExerciseModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		api = stubFetch();
		serve("categories", "equipment", "muscle-groups");
		client = createTestQueryClient();
		hooks.create.mockResolvedValue({ id: "new-1" });
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("shows each missing required field inline and focuses the first", async () => {
		const { dialog } = await openForm();
		await userEvent.click(
			dialog.getByRole("button", { name: "Create exercise" }),
		);
		const name = dialog.getByRole("textbox", { name: "Name (required)" });
		await expect.element(name).toHaveFocus();
		await expect.element(name).toHaveAttribute("aria-invalid", "true");
		await expect.element(name).toHaveAccessibleDescription("Enter a name.");
		await expect
			.element(dialog.getByRole("combobox", { name: "Category (required)" }))
			.toHaveAccessibleDescription("Select a category.");
		await expect
			.element(
				dialog.getByRole("group", { name: "Primary muscles (required)" }),
			)
			.toHaveAccessibleDescription("Select at least one primary muscle.");
		expect(hooks.create).not.toHaveBeenCalled();

		await name.fill("Landmine press");
		await expect.element(name).not.toHaveAttribute("aria-invalid");
		await userEvent.click(
			dialog.getByRole("button", { name: "Create exercise" }),
		);
		await expect
			.element(dialog.getByRole("combobox", { name: "Category (required)" }))
			.toHaveFocus();
	});

	it("keeps optional details under a closed disclosure and creates with every field", async () => {
		const { dialog, trigger } = await openForm();
		const optional = dialog.getByText("Optional details and instructions");
		await expect
			.element(dialog.getByRole("group", { name: "Secondary muscles" }))
			.not.toBeInTheDocument();
		await expect
			.element(dialog.getByRole("combobox", { name: "Force" }))
			.not.toBeInTheDocument();

		await dialog
			.getByRole("textbox", { name: "Name (required)" })
			.fill("  Landmine press ");
		await userEvent.click(
			dialog.getByRole("combobox", { name: "Category (required)" }),
		);
		await userEvent.click(page.getByRole("option", { name: "Strength" }));
		await userEvent.click(dialog.getByRole("combobox", { name: "Equipment" }));
		await userEvent.click(page.getByRole("option", { name: "Landmine" }));
		await userEvent.click(
			dialog
				.getByRole("group", { name: "Primary muscles (required)" })
				.getByRole("button", { name: "Shoulders" }),
		);

		await userEvent.click(optional);
		await userEvent.click(dialog.getByRole("combobox", { name: "Force" }));
		await userEvent.click(page.getByRole("option", { name: "Push" }));
		await userEvent.click(
			dialog
				.getByRole("group", { name: "Secondary muscles" })
				.getByRole("button", { name: "Triceps" }),
		);
		await dialog
			.getByRole("textbox", { name: "Instruction step 1" })
			.fill("Brace");
		await userEvent.click(dialog.getByRole("button", { name: "Add step" }));
		await expect
			.element(dialog.getByRole("textbox", { name: "Instruction step 2" }))
			.toHaveFocus();
		await userEvent.keyboard("Press");

		await userEvent.click(
			dialog.getByRole("button", { name: "Create exercise" }),
		);
		expect(hooks.create).toHaveBeenCalledWith({
			name: "Landmine press",
			categoryId: "strength",
			level: "beginner",
			equipmentId: "landmine",
			force: "push",
			mechanic: null,
			loadType: "external",
			primaryMuscleIds: ["shoulders"],
			secondaryMuscleIds: ["triceps"],
			instructions: ["Brace", "Press"],
		});
		await expect.element(dialog).not.toBeInTheDocument();
		await expect.element(trigger).toHaveFocus();
		expect(hooks.toast).toHaveBeenCalledWith("Landmine press created");
	});

	it("removes a step with focus on its neighbor and saves the level and mechanic", async () => {
		const { dialog } = await openForm();
		await dialog.getByRole("textbox", { name: "Name (required)" }).fill("Row");
		await userEvent.click(
			dialog.getByRole("combobox", { name: "Category (required)" }),
		);
		await userEvent.click(page.getByRole("option", { name: "Strength" }));
		await userEvent.click(dialog.getByRole("combobox", { name: "Level" }));
		await userEvent.click(page.getByRole("option", { name: "Expert" }));
		await userEvent.click(
			dialog
				.getByRole("group", { name: "Primary muscles (required)" })
				.getByRole("button", { name: "Triceps" }),
		);
		await userEvent.click(
			dialog.getByText("Optional details and instructions"),
		);
		await userEvent.click(dialog.getByRole("combobox", { name: "Mechanic" }));
		await userEvent.click(page.getByRole("option", { name: "Isolation" }));
		await dialog
			.getByRole("textbox", { name: "Instruction step 1" })
			.fill("Drop me");
		await userEvent.click(dialog.getByRole("button", { name: "Add step" }));
		await userEvent.keyboard("Keep me");
		await userEvent.click(
			dialog.getByRole("button", { name: "Remove step 1" }),
		);
		const remaining = dialog.getByRole("textbox", {
			name: "Instruction step 1",
		});
		await expect.element(remaining).toHaveValue("Keep me");
		await expect.element(remaining).toHaveFocus();
		await expect
			.element(dialog.getByRole("button", { name: /^Remove step/ }))
			.not.toBeInTheDocument();
		await userEvent.click(
			dialog.getByRole("button", { name: "Create exercise" }),
		);
		expect(hooks.create).toHaveBeenCalledWith(
			expect.objectContaining({
				level: "expert",
				mechanic: "isolation",
				equipmentId: null,
				instructions: ["Keep me"],
			}),
		);
	});

	it.each([
		{
			option: "Assisted",
			loadType: "assisted",
			hint: "Log the assistance as the weight. Less is better. Volume counts your body weight minus the assistance.",
		},
		{
			option: "Bodyweight",
			loadType: "bodyweight",
			hint: "Log only the weight you add, or 0 for none. Volume also counts your full body weight, so it suits exercises such as pull-ups and dips.",
		},
	])(
		"creates an exercise with the $loadType load type and explains what to log",
		async ({ option, loadType: savedLoadType, hint }) => {
			const { dialog } = await openForm();
			await dialog
				.getByRole("textbox", { name: "Name (required)" })
				.fill("My dip");
			await userEvent.click(
				dialog.getByRole("combobox", { name: "Category (required)" }),
			);
			await userEvent.click(page.getByRole("option", { name: "Strength" }));
			await userEvent.click(
				dialog
					.getByRole("group", { name: "Primary muscles (required)" })
					.getByRole("button", { name: "Triceps" }),
			);
			const loadType = dialog.getByRole("combobox", { name: "Load type" });
			await expect.element(loadType).toHaveTextContent("External Load");
			await expect.element(loadType).not.toHaveAccessibleDescription();
			await userEvent.click(loadType);
			await userEvent.click(page.getByRole("option", { name: option }));
			await expect.element(loadType).toHaveAccessibleDescription(hint);
			await userEvent.click(
				dialog.getByRole("button", { name: "Create exercise" }),
			);
			expect(hooks.create).toHaveBeenCalledWith(
				expect.objectContaining({ name: "My dip", loadType: savedLoadType }),
			);
		},
	);

	it("closes a clean form from its Close button", async () => {
		const { dialog, trigger } = await openForm();
		await userEvent.click(
			dialog.getByRole("button", { name: "Close", exact: true }),
		);
		await expect.element(dialog).not.toBeInTheDocument();
		await expect.element(trigger).toHaveFocus();
	});

	it("protects a dirty draft from Escape and backdrop presses until Cancel", async () => {
		const { dialog, trigger } = await openForm();
		await dialog
			.getByRole("textbox", { name: "Name (required)" })
			.fill("Draft");
		await userEvent.keyboard("{Escape}");
		await expect.element(dialog).toBeVisible();
		await userEvent.click(document.body, { position: { x: 5, y: 5 } });
		await expect.element(dialog).toBeVisible();
		await expect
			.element(dialog.getByRole("button", { name: "Cancel edits" }))
			.toBeVisible();
		await userEvent.click(
			dialog.getByRole("button", { name: "Cancel", exact: true }),
		);
		await expect.element(dialog).not.toBeInTheDocument();
		await expect.element(trigger).toHaveFocus();
	});

	it("keeps a draft when Escape arrives right after the first keystroke", async () => {
		const { dialog } = await openForm();
		const input = dialog
			.getByRole("textbox", { name: "Name (required)" })
			.element() as HTMLInputElement;
		const setValue = Object.getOwnPropertyDescriptor(
			HTMLInputElement.prototype,
			"value",
		)?.set;
		// Like a fast typist: only microtasks run between the keystroke and Escape, not a render
		// scheduled from a passive effect.
		setValue?.call(input, "D");
		input.dispatchEvent(new Event("input", { bubbles: true }));
		for (let i = 0; i < 5; i++) await Promise.resolve();
		input.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				bubbles: true,
				cancelable: true,
			}),
		);
		await expect.element(dialog).toBeVisible();
		await expect
			.element(dialog.getByRole("textbox", { name: "Name (required)" }))
			.toHaveValue("D");
	});

	it("keeps every change when two arrive before the form re-renders", async () => {
		const { dialog } = await openForm();
		const primary = dialog.getByRole("group", {
			name: "Primary muscles (required)",
		});
		const shoulders = primary.getByRole("button", { name: "Shoulders" });
		const triceps = primary.getByRole("button", { name: "Triceps" });
		await expect.element(triceps).toBeVisible();
		// One task, so React has not re-rendered between the two clicks.
		(shoulders.element() as HTMLButtonElement).click();
		(triceps.element() as HTMLButtonElement).click();
		await expect.element(shoulders).toHaveAttribute("aria-pressed", "true");
		await expect.element(triceps).toHaveAttribute("aria-pressed", "true");
	});

	it("keeps the header and footer fixed while only the form body scrolls", async () => {
		// A full catalog of muscles makes the form taller than the sheet.
		const manyMuscles = Array.from({ length: 24 }, (_, index) => ({
			id: `muscle-${index}`,
			name: `muscle group ${index}`,
		}));
		api.answer(listPath("muscle-groups"), succeedWith(manyMuscles));
		await page.viewport(390, 664);
		await renderWithClient(<Harness />);
		await userEvent.click(page.getByRole("button", { name: "New exercise" }));
		const dialog = page.getByRole("dialog", { name: "New custom exercise" });
		await expect.element(dialog).toBeVisible();
		const surface = dialog.element() as HTMLElement;
		await expect
			.element(dialog.getByRole("button", { name: /muscle group 23/i }))
			.toBeInTheDocument();
		// WebKit scrolls clipped ancestors into view on focus; the surface must not move.
		surface.scrollTop = 200;
		expect(surface.scrollTop).toBe(0);
		await expect
			.element(dialog.getByRole("heading", { name: "New custom exercise" }))
			.toBeInViewport();
		await expect
			.element(dialog.getByRole("button", { name: "Create exercise" }))
			.toBeInViewport();
	});

	it("keeps the draft and shows a failed save inline", async () => {
		hooks.create.mockRejectedValue(new Error("Name already exists"));
		const { dialog } = await openForm();
		await dialog.getByRole("textbox", { name: "Name (required)" }).fill("Dup");
		await userEvent.click(
			dialog.getByRole("combobox", { name: "Category (required)" }),
		);
		await userEvent.click(page.getByRole("option", { name: "Stretching" }));
		await userEvent.click(
			dialog
				.getByRole("group", { name: "Primary muscles (required)" })
				.getByRole("button", { name: "Triceps" }),
		);
		await userEvent.click(
			dialog.getByRole("button", { name: "Create exercise" }),
		);
		await expect
			.element(
				dialog.getByText(
					"Name already exists. Your changes are kept; try again.",
				),
			)
			.toBeVisible();
		await expect
			.element(dialog.getByRole("textbox", { name: "Name (required)" }))
			.toHaveValue("Dup");
	});

	it("says that categories failed to load and offers them after a retry", async () => {
		fail("categories");
		const { dialog } = await openForm();
		const name = dialog.getByRole("textbox", { name: "Name (required)" });
		await name.fill("Landmine press");
		const error = dialog.getByText("Could not load categories.");
		await expect.element(error).toBeVisible();

		serve("categories");
		await userEvent.click(
			dialog.getByRole("button", { name: "Retry loading options" }),
		);

		const category = dialog.getByRole("combobox", {
			name: "Category (required)",
		});
		await expect.element(category).toHaveFocus();
		await expect.element(error).not.toBeInTheDocument();
		await expect
			.element(dialog.getByRole("button", { name: "Retry loading options" }))
			.not.toBeInTheDocument();
		await expect.element(name).toHaveValue("Landmine press");
		// The retry did not submit: nothing was created or reported missing.
		await expect.element(category).not.toHaveAttribute("aria-invalid");
		expect(hooks.create).not.toHaveBeenCalled();
		await userEvent.click(category);
		await expect
			.element(page.getByRole("option", { name: "Strength" }))
			.toBeVisible();
	});

	it("says that the optional equipment failed to load and focuses it once it has", async () => {
		fail("equipment");
		const { dialog } = await openForm();
		const error = dialog.getByText("Could not load equipment.");
		await expect.element(error).toBeVisible();
		const retry = dialog.getByRole("button", {
			name: "Retry loading options",
		});

		// Failing again brings the error back and leaves focus on the button.
		await userEvent.click(retry);
		await expect.poll(() => api.calls()).toHaveLength(4);
		await expect.element(error).toBeVisible();
		await expect.element(retry).toHaveAttribute("aria-disabled", "false");
		await expect.element(retry).toHaveFocus();

		serve("equipment");
		await userEvent.click(retry);

		const equipment = dialog.getByRole("combobox", { name: "Equipment" });
		await expect.element(equipment).toHaveFocus();
		await expect.element(retry).not.toBeInTheDocument();
		await userEvent.click(equipment);
		await expect
			.element(page.getByRole("option", { name: "Landmine" }))
			.toBeVisible();
	});

	it("focuses the first primary muscle once the muscles have loaded", async () => {
		fail("muscle-groups");
		const { dialog } = await openForm();
		await expect
			.element(dialog.getByText("Could not load muscles."))
			.toBeVisible();

		serve("muscle-groups");
		await userEvent.click(
			dialog.getByRole("button", { name: "Retry loading options" }),
		);

		await expect
			.element(
				dialog
					.getByRole("group", { name: "Primary muscles (required)" })
					.getByRole("button", { name: "Shoulders" }),
			)
			.toHaveFocus();
	});

	it("retries every failed list at once and names those still missing", async () => {
		fail("categories", "equipment", "muscle-groups");
		const { dialog } = await openForm();
		await expect
			.element(
				dialog.getByText("Could not load categories, equipment, and muscles."),
			)
			.toBeVisible();
		const retry = dialog.getByRole("button", {
			name: "Retry loading options",
		});

		serve("categories");
		await userEvent.click(retry);

		await expect
			.element(dialog.getByText("Could not load equipment and muscles."))
			.toBeVisible();
		await expect.element(retry).toHaveFocus();

		serve("categories", "equipment", "muscle-groups");
		await userEvent.click(retry);

		await expect
			.element(dialog.getByRole("combobox", { name: "Equipment" }))
			.toHaveFocus();
		await expect.element(retry).not.toBeInTheDocument();
	});

	it("stays clean through a failure and its retry", async () => {
		fail("categories");
		const { dialog } = await openForm();
		const retry = dialog.getByRole("button", {
			name: "Retry loading options",
		});
		serve("categories");
		await userEvent.click(retry);
		await expect.element(retry).not.toBeInTheDocument();

		await userEvent.keyboard("{Escape}");

		await expect.element(dialog).not.toBeInTheDocument();
	});

	it("keeps choices, and stays dirty, through a failure and its retry", async () => {
		fail("equipment");
		const { dialog } = await openForm();
		const category = dialog.getByRole("combobox", {
			name: "Category (required)",
		});
		await userEvent.click(category);
		await userEvent.click(page.getByRole("option", { name: "Stretching" }));
		const triceps = dialog
			.getByRole("group", { name: "Primary muscles (required)" })
			.getByRole("button", { name: "Triceps" });
		await userEvent.click(triceps);
		const retry = dialog.getByRole("button", {
			name: "Retry loading options",
		});

		serve("equipment");
		await userEvent.click(retry);
		await expect.element(retry).not.toBeInTheDocument();

		await expect.element(category).toHaveTextContent("Stretching");
		await expect.element(triceps).toHaveAttribute("aria-pressed", "true");
		await userEvent.keyboard("{Escape}");
		await expect.element(dialog).toBeVisible();
	});

	it("moves focus off Retry when a list recovers by itself while another still loads", async () => {
		fail("categories");
		api.answer(listPath("muscle-groups"), holdAnswer());
		const { dialog } = await openForm();
		const retry = dialog.getByRole("button", {
			name: "Retry loading options",
		});
		await expect.element(retry).toBeVisible();
		(retry.element() as HTMLButtonElement).focus();

		serve("categories");
		await client.refetchQueries({ queryKey: queryKeys.lookups.categories() });

		await expect
			.element(dialog.getByRole("combobox", { name: "Category (required)" }))
			.toHaveFocus();
		await expect.element(retry).not.toBeInTheDocument();
	});

	it.each(["before", "as"])(
		"names a list that fails %s a pressed retry succeeds, and retries it",
		async (order) => {
			// The first request for the muscles is held, and later ones succeed
			const muscles = holdAnswer();
			api.answer(
				listPath("muscle-groups"),
				muscles,
				succeedWith(options["muscle-groups"]),
			);
			fail("categories");
			const { dialog } = await openForm();
			const retry = dialog.getByRole("button", {
				name: "Retry loading options",
			});
			await expect.element(retry).toBeVisible();

			const categories = holdAnswer();
			api.answer(listPath("categories"), categories, failWith());
			await userEvent.click(retry);
			await expect.element(retry).toHaveAttribute("aria-disabled", "true");
			muscles.release(failWith());
			if (order === "before") {
				await expect
					.element(dialog.getByText("Could not load categories and muscles."))
					.toBeVisible();
			}
			categories.release(succeedWith(options.categories));

			await expect
				.element(dialog.getByText("Could not load muscles."))
				.toBeVisible();
			await expect.element(retry).toHaveAttribute("aria-disabled", "false");
			await expect.element(retry).toHaveFocus();

			await userEvent.click(retry);

			await expect
				.element(dialog.getByRole("button", { name: "Shoulders" }))
				.toHaveFocus();
			await expect.element(retry).not.toBeInTheDocument();
		},
	);

	it("keeps the loaded options when a background refetch fails", async () => {
		const { dialog } = await openForm();
		const triceps = dialog.getByRole("button", { name: "Triceps" });
		await expect.element(triceps).toBeVisible();

		fail("categories", "equipment", "muscle-groups");
		await client.refetchQueries();

		expect(
			client
				.getQueryCache()
				.getAll()
				.map((query) => query.state.status),
		).toEqual(["error", "error", "error"]);
		await expect.element(triceps).toBeVisible();
		await expect
			.element(dialog.getByRole("button", { name: "Retry loading options" }))
			.not.toBeInTheDocument();
		await userEvent.click(
			dialog.getByRole("combobox", { name: "Category (required)" }),
		);
		await expect
			.element(page.getByRole("option", { name: "Strength" }))
			.toBeVisible();
	});

	it("shows an edited exercise's saved choices after a retry, without changing it", async () => {
		fail("categories", "equipment", "muscle-groups");
		const onDirtyChange = vi.fn();
		await page.viewport(1280, 800);
		await renderWithClient(
			<ExerciseForm
				exercise={createExerciseDetail({
					name: "Landmine press",
					categoryId: "strength",
					equipmentId: "landmine",
					primaryMuscleIds: ["shoulders"],
				})}
				onCancel={vi.fn()}
				onSaved={vi.fn()}
				onDirtyChange={onDirtyChange}
			/>,
		);
		const retry = page.getByRole("button", { name: "Retry loading options" });
		await expect
			.element(
				page.getByText("Could not load categories, equipment, and muscles."),
			)
			.toBeVisible();

		serve("categories", "equipment", "muscle-groups");
		await userEvent.click(retry);

		const category = page.getByRole("combobox", {
			name: "Category (required)",
		});
		await expect.element(category).toHaveFocus();
		await expect.element(category).toHaveTextContent("Strength");
		await expect
			.element(page.getByRole("combobox", { name: "Equipment" }))
			.toHaveTextContent("Landmine");
		expect(onDirtyChange).not.toHaveBeenCalledWith(true);
		expect(hooks.update).not.toHaveBeenCalled();
		await userEvent.click(page.getByRole("button", { name: "Save changes" }));
		expect(hooks.update).toHaveBeenCalledWith(
			expect.objectContaining({
				categoryId: "strength",
				equipmentId: "landmine",
				primaryMuscleIds: ["shoulders"],
			}),
		);
	});

	describe("the unassisted version", () => {
		const SEARCH = "/api/exercises/search";
		const pullUp = createExerciseSummary({ id: "pullup", name: "Pull-up" });
		const dip = createExerciseSummary({ id: "dip", name: "Dip" });
		const field = page.getByRole("combobox", { name: "Unassisted version" });
		const searchBox = page.getByPlaceholder("Search exercises...");
		const option = (name: string) =>
			page.getByRole("option", { name, exact: true });

		beforeEach(() => {
			api.answer(SEARCH, (url) =>
				Response.json(
					[dip, pullUp].filter(({ name }) =>
						name
							.toLowerCase()
							.includes((url.searchParams.get("q") ?? "").toLowerCase()),
					),
				),
			);
		});

		async function chooseLoadType(name: string) {
			await userEvent.click(page.getByRole("combobox", { name: "Load type" }));
			await userEvent.click(option(name));
		}

		/** The edit form of an assisted exercise that is linked to `Pull-up`. */
		async function editLinked(
			overrides: Parameters<typeof createExerciseDetail>[0] = {},
		) {
			const onDirtyChange = vi.fn();
			await page.viewport(1280, 800);
			await renderWithClient(
				<ExerciseForm
					exercise={createExerciseDetail({
						id: "band",
						name: "Band pull-up",
						categoryId: "strength",
						loadType: "assisted",
						primaryMuscleIds: ["shoulders"],
						unassistedVersion: { id: "pullup", name: "Pull-up" },
						...overrides,
					})}
					onCancel={vi.fn()}
					onSaved={vi.fn()}
					onDirtyChange={onDirtyChange}
				/>,
			);
			return onDirtyChange;
		}

		async function save() {
			await userEvent.click(page.getByRole("button", { name: "Save changes" }));
			expect(hooks.update).toHaveBeenCalledOnce();
			return hooks.update.mock.lastCall?.[0];
		}

		it("is offered for an assisted exercise only, searched and saved", async () => {
			const { dialog } = await openForm();
			await expect.element(field).not.toBeInTheDocument();
			await dialog
				.getByRole("textbox", { name: "Name (required)" })
				.fill("Band pull-up");
			await userEvent.click(
				dialog.getByRole("combobox", { name: "Category (required)" }),
			);
			await userEvent.click(option("Strength"));
			await userEvent.click(
				dialog
					.getByRole("group", { name: "Primary muscles (required)" })
					.getByRole("button", { name: "Shoulders" }),
			);
			await chooseLoadType("Assisted");
			await expect.element(field).toHaveTextContent("None");

			await userEvent.click(field);
			await searchBox.fill("pull");
			await expect.element(option("Dip")).not.toBeInTheDocument();
			await userEvent.keyboard("{Enter}");

			await expect.element(field).toHaveTextContent("Pull-up");
			expect(
				api.calls(SEARCH).at(-1)?.searchParams.get("unassistedVersionFor"),
			).toBe("custom");
			await userEvent.click(
				dialog.getByRole("button", { name: "Create exercise" }),
			);
			expect(hooks.create).toHaveBeenCalledWith(
				expect.objectContaining({
					loadType: "assisted",
					unassistedVersionId: "pullup",
				}),
			);
		});

		it("is changed on an edited exercise, which isn't offered itself", async () => {
			const onDirtyChange = await editLinked();
			await expect.element(field).toHaveTextContent("Pull-up");
			expect(onDirtyChange).not.toHaveBeenCalledWith(true);

			await userEvent.click(field);
			await userEvent.click(option("Dip"));

			expect(onDirtyChange).toHaveBeenLastCalledWith(true);
			expect(api.calls(SEARCH).at(-1)?.searchParams.get("exclude")).toBe(
				"band",
			);
			await expect(save()).resolves.toMatchObject({
				unassistedVersionId: "dip",
			});
		});

		it("is cleared with None", async () => {
			await editLinked();

			await userEvent.click(field);
			await userEvent.click(option("None"));

			await expect.element(field).toHaveTextContent("None");
			await expect(save()).resolves.toMatchObject({
				unassistedVersionId: null,
			});
		});

		it("keeps a link to an archived exercise through other edits", async () => {
			await editLinked({
				unassistedVersion: {
					id: "pullup",
					name: "Pull-up",
					archivedAt: new Date(),
				},
			});
			await expect.element(field).toHaveTextContent("Pull-up (archived)");

			await page
				.getByRole("textbox", { name: "Name (required)" })
				.fill("Purple band pull-up");

			await expect(save()).resolves.not.toHaveProperty("unassistedVersionId");
		});

		it("says that exercises are loading, and when none match", async () => {
			const results = holdAnswer();
			api.answer(SEARCH, results, succeedWith([]));
			await editLinked();
			await userEvent.click(field);
			const loading = page.getByText("Loading exercises…");
			await expect.element(loading).toBeVisible();

			results.release(succeedWith([pullUp]));
			await expect.element(option("Pull-up")).toBeVisible();
			await expect.element(loading).not.toBeInTheDocument();

			await searchBox.fill("curl");
			await expect.element(page.getByText("No exercises found")).toBeVisible();
			await expect.element(option("None")).not.toBeInTheDocument();
		});

		it("says that the search failed and offers its results after a retry", async () => {
			api.answer(SEARCH, failWith(), succeedWith([pullUp]));
			await editLinked();
			await userEvent.click(field);
			await expect
				.element(page.getByText("Could not load exercises."))
				.toBeVisible();
			await expect
				.element(page.getByText("No exercises found"))
				.not.toBeInTheDocument();

			await userEvent.click(
				page.getByRole("button", { name: "Retry loading exercises" }),
			);

			await expect.element(option("Pull-up")).toBeVisible();
			await expect.element(searchBox).toHaveFocus();
		});
	});

	describe("with lookups the catalog has retired", () => {
		beforeEach(() => {
			const retired = (id: string) => ({ id, name: id, retired: true });
			for (const [list, lookup] of [
				["categories", retired("cardio")],
				["equipment", retired("sled")],
				["muscle-groups", retired("neck")],
			] as const) {
				api.answer(listPath(list), succeedWith([...options[list], lookup]));
			}
		});

		it("doesn't offer them for a new exercise", async () => {
			const { dialog } = await openForm();
			const primary = dialog.getByRole("group", {
				name: "Primary muscles (required)",
			});
			await expect
				.element(primary.getByRole("button", { name: "Triceps" }))
				.toBeVisible();
			await expect
				.element(primary.getByRole("button", { name: "Neck" }))
				.not.toBeInTheDocument();
			for (const [field, offered, retired] of [
				["Category (required)", "Strength", "Cardio"],
				["Equipment", "Landmine", "Sled"],
			]) {
				await userEvent.click(dialog.getByRole("combobox", { name: field }));
				await expect
					.element(page.getByRole("option", { name: offered }))
					.toBeVisible();
				await expect
					.element(page.getByRole("option", { name: retired }))
					.not.toBeInTheDocument();
				await userEvent.keyboard("{Escape}");
			}
		});

		it("keeps those that the edited exercise uses", async () => {
			await renderWithClient(
				<ExerciseForm
					exercise={createExerciseDetail({
						categoryId: "cardio",
						equipmentId: "sled",
						primaryMuscleIds: ["neck"],
					})}
					onCancel={vi.fn()}
					onSaved={vi.fn()}
					onDirtyChange={vi.fn()}
				/>,
			);

			await expect
				.element(page.getByRole("combobox", { name: "Category (required)" }))
				.toHaveTextContent("Cardio");
			await expect
				.element(page.getByRole("combobox", { name: "Equipment" }))
				.toHaveTextContent("Sled");
			const neck = page
				.getByRole("group", { name: "Primary muscles (required)" })
				.getByRole("button", { name: "Neck" });
			await expect.element(neck).toHaveAttribute("aria-pressed", "true");
			// Unchecking it can be undone.
			await userEvent.click(neck);
			await expect.element(neck).toHaveAttribute("aria-pressed", "false");
		});
	});
});
