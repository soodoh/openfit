import "@/styles/globals.css";
import { useRef, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { Exercise } from "@/lib/types";
import { createExercise } from "@/test/fixtures";
import { ExerciseDetailModal } from "./ExerciseDetailModal";

const hooks = vi.hoisted(() => ({
	auth: vi.fn(),
	exercise: vi.fn(),
	history: vi.fn(),
	update: vi.fn(),
	remove: vi.fn(),
	toast: vi.fn(),
}));

vi.mock("@unpic/react", () => ({
	Image: ({ alt }: { alt: string }) => <img alt={alt} />,
}));

vi.mock("@/components/providers/AuthProvider", () => ({
	useAuth: () => hooks.auth(),
}));

vi.mock("@/lib/toast", () => ({
	toast: { success: hooks.toast, error: vi.fn() },
}));

vi.mock("@/hooks", () => ({
	useExercise: (id: string | undefined) => hooks.exercise(id),
	useExerciseHistory: (...args: unknown[]) => hooks.history(...args),
	useUpdateUserExercise: () => ({ mutateAsync: hooks.update }),
	useCreateUserExercise: () => ({ mutateAsync: vi.fn() }),
	useDeleteUserExercise: () => ({ mutateAsync: hooks.remove }),
	useCategories: () => ({
		data: [{ id: "strength", name: "strength" }],
	}),
	useEquipment: () => ({
		data: [{ id: "barbell", name: "barbell" }],
	}),
	useMuscleGroups: () => ({
		data: [
			{ id: "chest", name: "chest" },
			{ id: "triceps", name: "triceps" },
			{ id: "shoulders", name: "shoulders" },
		],
	}),
}));

const bench = createExercise({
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
	imageUrl: "/bench-cover.jpg",
});
const landmine = createExercise({
	id: "landmine",
	name: "Landmine Press",
	categoryId: "strength",
	level: "beginner",
	force: "push",
	primaryMuscleIds: ["shoulders"],
	secondaryMuscleIds: [],
	instructions: ["Brace"],
	createdByUserId: "user-1",
});

let stored: Record<string, Exercise>;

function Harness({
	exercise,
	initialView,
	onDeleted,
}: {
	exercise: Exercise;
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
	exercise: Exercise,
	{
		signedIn = true,
		...props
	}: {
		signedIn?: boolean;
		initialView?: "overview" | "history";
		onDeleted?: () => void;
	} = {},
) {
	hooks.auth.mockReturnValue({ isAuthenticated: signedIn, isLoading: false });
	await page.viewport(1280, 800);
	await render(<Harness exercise={exercise} {...props} />);
	const opener = page.getByRole("button", { name: "Open details" });
	await userEvent.click(opener);
	const dialog = page.getByRole("dialog");
	await expect.element(dialog).toBeVisible();
	return { dialog, opener };
}

describe("ExerciseDetailModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		stored = { bench, landmine };
		hooks.exercise.mockImplementation((id: string | undefined) => ({
			data: id ? stored[id] : undefined,
		}));
		hooks.history.mockReturnValue({
			data: undefined,
			isLoading: false,
			isError: false,
		});
		hooks.update.mockImplementation(
			async (input: Exercise & { id: string }) => {
				stored = { ...stored, [input.id]: { ...stored[input.id], ...input } };
				return { success: true };
			},
		);
		hooks.remove.mockResolvedValue({ success: true });
	});

	it("shows guests the full Overview without tabs, history or custom actions", async () => {
		const { dialog, opener } = await openDetail(bench, { signedIn: false });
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
		expect(hooks.history).toHaveBeenLastCalledWith("bench", { enabled: false });
		await userEvent.click(
			dialog.getByRole("button", { name: "Close", exact: true }),
		);
		await expect.element(dialog).not.toBeInTheDocument();
		await expect.element(opener).toHaveFocus();
	});

	it("falls back to the row's image and name before details load", async () => {
		stored = {};
		const { dialog } = await openDetail(
			{ ...bench, imageUrls: undefined },
			{ signedIn: false },
		);
		await expect
			.element(dialog.getByRole("heading", { name: "Bench Press" }))
			.toBeVisible();
		await expect
			.element(dialog.getByRole("img", { name: "Bench Press" }))
			.toBeInTheDocument();
	});

	it("opens directly on History and loads history only while it is selected", async () => {
		hooks.history.mockReturnValue({
			data: undefined,
			isLoading: true,
			isError: false,
		});
		const { dialog } = await openDetail(bench, { initialView: "history" });
		const history = dialog.getByRole("tab", { name: "History" });
		await expect.element(history).toHaveAttribute("aria-selected", "true");
		await expect
			.element(dialog.getByRole("status", { name: "Loading exercise history" }))
			.toBeVisible();
		expect(hooks.history).toHaveBeenLastCalledWith("bench", { enabled: true });

		await userEvent.click(dialog.getByRole("tab", { name: "Overview" }));
		expect(hooks.history).toHaveBeenLastCalledWith("bench", {
			enabled: false,
		});
		await expect.element(dialog.getByText("Set your shoulders")).toBeVisible();
	});

	it("keeps the history error and empty states", async () => {
		hooks.history.mockReturnValue({
			data: undefined,
			isLoading: false,
			isError: true,
		});
		const { dialog } = await openDetail(bench, { initialView: "history" });
		await expect
			.element(dialog.getByText("Failed to load exercise history"))
			.toBeVisible();
		hooks.history.mockReturnValue({
			data: {
				exerciseId: "bench",
				personalBests: {
					maxWeight: null,
					bestE1rm: null,
					bestSetVolume: null,
					totalSessions: 0,
				},
				sessions: [],
			},
			isLoading: false,
			isError: false,
		});
		await userEvent.click(dialog.getByRole("tab", { name: "Overview" }));
		await userEvent.click(dialog.getByRole("tab", { name: "History" }));
		await expect
			.element(dialog.getByText("No workout history yet"))
			.toBeVisible();
	});

	it("offers Edit exercise and Delete only on the user's custom exercise", async () => {
		const { dialog } = await openDetail(bench);
		await expect
			.element(dialog.getByRole("button", { name: "Edit exercise" }))
			.not.toBeInTheDocument();
		await expect
			.element(dialog.getByRole("button", { name: "Delete" }))
			.not.toBeInTheDocument();
	});

	it("edits in place with existing values visible and returns to the same exercise", async () => {
		const { dialog } = await openDetail(landmine);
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
		const { dialog } = await openDetail(landmine);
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

	it("requires a named confirmation before deleting and moves focus to a browse control", async () => {
		const onDeleted = vi.fn();
		const { dialog } = await openDetail(landmine, { onDeleted });
		await userEvent.click(dialog.getByRole("button", { name: "Delete" }));
		const confirm = page.getByRole("dialog", {
			name: "Delete Landmine Press?",
		});
		await expect
			.element(confirm.getByText(/permanently deletes Landmine Press/))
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

	it("keeps the confirmation open and explains a failed delete", async () => {
		hooks.remove.mockRejectedValue(new Error("Server unavailable"));
		const { dialog } = await openDetail(landmine);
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
		const { dialog } = await openDetail(landmine, { onDeleted });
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
});
