import "@/styles/globals.css";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { CustomExerciseModal } from "./CustomExerciseModal";

const hooks = vi.hoisted(() => ({
	create: vi.fn(),
	toast: vi.fn(),
	extraMuscles: [] as Array<{ id: string; name: string }>,
}));

vi.mock("@/hooks", () => ({
	useCreateUserExercise: () => ({ mutateAsync: hooks.create }),
	useUpdateUserExercise: () => ({ mutateAsync: vi.fn() }),
	useCategories: () => ({
		data: [
			{ id: "strength", name: "strength" },
			{ id: "stretching", name: "stretching" },
		],
	}),
	useEquipment: () => ({
		data: [{ id: "landmine", name: "landmine" }],
	}),
	useMuscleGroups: () => ({
		data: [
			{ id: "shoulders", name: "shoulders" },
			{ id: "triceps", name: "triceps" },
			...hooks.extraMuscles,
		],
	}),
}));

vi.mock("@/lib/toast", () => ({
	toast: { success: hooks.toast, error: vi.fn() },
}));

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

async function openForm() {
	await page.viewport(1280, 800);
	await render(<Harness />);
	const trigger = page.getByRole("button", { name: "New exercise" });
	await userEvent.click(trigger);
	const dialog = page.getByRole("dialog", { name: "New custom exercise" });
	await expect.element(dialog).toBeVisible();
	return { dialog, trigger };
}

describe("CustomExerciseModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		hooks.extraMuscles = [];
		hooks.create.mockResolvedValue({ id: "new-1" });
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

	it("creates an assisted exercise and explains what to log", async () => {
		const { dialog } = await openForm();
		await dialog
			.getByRole("textbox", { name: "Name (required)" })
			.fill("Assisted dip");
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
		await userEvent.click(page.getByRole("option", { name: "Assisted" }));
		await expect
			.element(loadType)
			.toHaveAccessibleDescription(
				"Log the assistance as the weight. Less is better, and it adds no volume.",
			);
		await userEvent.click(
			dialog.getByRole("button", { name: "Create exercise" }),
		);
		expect(hooks.create).toHaveBeenCalledWith(
			expect.objectContaining({ name: "Assisted dip", loadType: "assisted" }),
		);
	});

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
		// One task, so React has not re-rendered between the two clicks.
		(shoulders.element() as HTMLButtonElement).click();
		(triceps.element() as HTMLButtonElement).click();
		await expect.element(shoulders).toHaveAttribute("aria-pressed", "true");
		await expect.element(triceps).toHaveAttribute("aria-pressed", "true");
	});

	it("keeps the header and footer fixed while only the form body scrolls", async () => {
		// A full catalog of muscles makes the form taller than the sheet.
		hooks.extraMuscles = Array.from({ length: 24 }, (_, index) => ({
			id: `muscle-${index}`,
			name: `muscle group ${index}`,
		}));
		await page.viewport(390, 664);
		await render(<Harness />);
		await userEvent.click(page.getByRole("button", { name: "New exercise" }));
		const dialog = page.getByRole("dialog", { name: "New custom exercise" });
		await expect.element(dialog).toBeVisible();
		const surface = dialog.element() as HTMLElement;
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
});
