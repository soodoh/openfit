import { createContext, type ReactNode, useContext } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { CustomExerciseModal } from "./custom-exercise-modal";

const mockCreateExercise = vi.fn();
const mockUpdateExercise = vi.fn();
const mockToastSuccess = vi.fn();

const SelectValueContext = createContext<(value: string) => void>(() => {});

vi.mock("@/components/ui/dialog", () => ({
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
					Dismiss dialog
				</button>
				{children}
			</div>
		) : null,
	DialogContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogDescription: ({ children }: { children: ReactNode }) => (
		<p>{children}</p>
	),
	DialogFooter: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogHeader: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
}));

vi.mock("@/components/ui/select", () => ({
	Select: ({
		children,
		onValueChange,
		value,
	}: {
		children: ReactNode;
		onValueChange?: (value: string) => void;
		value?: string;
	}) => (
		<SelectValueContext.Provider value={onValueChange ?? (() => undefined)}>
			<div data-value={value}>{children}</div>
		</SelectValueContext.Provider>
	),
	SelectContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	SelectItem: ({ children, value }: { children: ReactNode; value: string }) => {
		const onValueChange = useContext(SelectValueContext);
		return (
			<button type="button" onClick={() => onValueChange(value)}>
				{children}
			</button>
		);
	},
	SelectTrigger: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	SelectValue: ({ placeholder }: { placeholder?: string }) => (
		<span>{placeholder}</span>
	),
}));

vi.mock("@/hooks", () => ({
	useCreateUserExercise: () => ({ mutateAsync: mockCreateExercise }),
	useUpdateUserExercise: () => ({ mutateAsync: mockUpdateExercise }),
	useCategories: () => ({
		data: [{ id: "cat-strength", name: "strength" }],
	}),
	useEquipment: () => ({
		data: [{ id: "eq-barbell", name: "barbell" }],
	}),
	useMuscleGroups: () => ({
		data: [
			{ id: "mg-shoulders", name: "shoulders" },
			{ id: "mg-triceps", name: "triceps" },
		],
	}),
}));

vi.mock("@/lib/toast", () => ({
	toast: {
		success: (...args: unknown[]) => mockToastSuccess(...args),
	},
}));

describe("CustomExerciseModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockCreateExercise.mockResolvedValue({ id: "ex-new" });
		mockUpdateExercise.mockResolvedValue({ success: true });
	});

	it("validates required fields and creates a custom exercise with muscles and instructions", async () => {
		const onClose = vi.fn();
		const screen = await render(<CustomExerciseModal open onClose={onClose} />);

		// Missing name
		await userEvent.click(
			screen.getByRole("button", { name: "Create Exercise" }),
		);
		await expect
			.element(screen.getByText("Exercise name is required"))
			.toBeInTheDocument();

		// Missing category
		await screen.getByLabelText("Name *").fill("Landmine Press");
		await userEvent.click(
			screen.getByRole("button", { name: "Create Exercise" }),
		);
		await expect
			.element(screen.getByText("Category is required"))
			.toBeInTheDocument();

		// Missing primary muscle
		await userEvent.click(screen.getByRole("button", { name: "Strength" }));
		await userEvent.click(
			screen.getByRole("button", { name: "Create Exercise" }),
		);
		await expect
			.element(screen.getByText("Select at least one primary muscle"))
			.toBeInTheDocument();

		// Select level, equipment, force, mechanic, muscles, and instructions
		await userEvent.click(screen.getByRole("button", { name: "Intermediate" }));
		await userEvent.click(screen.getByRole("button", { name: "Barbell" }));
		await userEvent.click(screen.getByRole("button", { name: "Push" }));
		await userEvent.click(screen.getByRole("button", { name: "Compound" }));

		const primaryGroup = screen.getByRole("group", {
			name: "Primary Muscles",
		});
		const secondaryGroup = screen.getByRole("group", {
			name: "Secondary Muscles",
		});
		await userEvent.click(
			primaryGroup.getByRole("button", { name: "Shoulders" }),
		);
		await userEvent.click(
			secondaryGroup.getByRole("button", { name: "Triceps" }),
		);
		// Selecting shoulders as secondary then primary tests toggle exclusivity
		await userEvent.click(
			secondaryGroup.getByRole("button", { name: "Shoulders" }),
		);
		await userEvent.click(
			primaryGroup.getByRole("button", { name: "Shoulders" }),
		);

		await screen.getByLabelText("Instruction step 1").fill("Brace your core");
		await userEvent.click(screen.getByRole("button", { name: "Add Step" }));
		await screen.getByLabelText("Instruction step 2").fill("Press upward");
		await userEvent.click(screen.getByRole("button", { name: "Add Step" }));
		await userEvent.click(
			screen.getByRole("button", { name: "Remove step 3" }),
		);

		await userEvent.click(
			screen.getByRole("button", { name: "Create Exercise" }),
		);

		expect(mockCreateExercise).toHaveBeenCalledWith({
			name: "Landmine Press",
			categoryId: "cat-strength",
			level: "intermediate",
			equipmentId: "eq-barbell",
			force: "push",
			mechanic: "compound",
			primaryMuscleIds: ["mg-shoulders"],
			secondaryMuscleIds: ["mg-triceps"],
			instructions: ["Brace your core", "Press upward"],
		});
		expect(mockToastSuccess).toHaveBeenCalledWith("Custom exercise created");
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("pre-fills fields in edit mode, updates the exercise, and displays API errors", async () => {
		const onClose = vi.fn();
		mockUpdateExercise.mockRejectedValueOnce(new Error("Save failed"));

		const screen = await render(
			<CustomExerciseModal
				open
				onClose={onClose}
				exercise={{
					id: "ex-custom",
					name: "Old Name",
					categoryId: "cat-strength",
					level: "beginner",
					equipmentId: "eq-barbell",
					force: "push",
					mechanic: "compound",
					createdByUserId: "user-1",
					primaryMuscleIds: ["mg-shoulders"],
					secondaryMuscleIds: ["mg-triceps"],
					instructions: ["Step one"],
					createdAt: new Date(),
					updatedAt: new Date(),
				}}
			/>,
		);

		await expect
			.element(screen.getByRole("heading", { name: "Edit Custom Exercise" }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByLabelText("Name *"))
			.toHaveValue("Old Name");

		await screen.getByLabelText("Name *").fill("New Name");
		await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));
		await expect.element(screen.getByText("Save failed")).toBeInTheDocument();
		expect(onClose).not.toHaveBeenCalled();

		// Retry succeeds
		await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));
		expect(mockUpdateExercise).toHaveBeenLastCalledWith(
			expect.objectContaining({
				id: "ex-custom",
				name: "New Name",
			}),
		);
		expect(mockToastSuccess).toHaveBeenCalledWith("Custom exercise updated");
		expect(onClose).toHaveBeenCalledTimes(1);
	});
});
