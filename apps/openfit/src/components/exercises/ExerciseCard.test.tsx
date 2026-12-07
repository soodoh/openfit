import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createExercise } from "@/test/fixtures";
import { ExerciseCard } from "./ExerciseCard";

const mockGetCategoryName = vi.fn();
const mockGetEquipmentName = vi.fn();
const mockGetMuscleGroupNames = vi.fn();

vi.mock("@unpic/react", () => ({
	Image: ({ alt }: { alt: string }) => <img alt={alt} />,
}));

vi.mock("./ExerciseDetailModal", () => ({
	ExerciseDetailModal: ({
		open,
		onClose,
	}: {
		open: boolean;
		onClose: () => void;
	}) =>
		open ? (
			<div>
				<span>exercise detail open</span>
				<button type="button" onClick={onClose}>
					Close detail
				</button>
			</div>
		) : null,
}));

vi.mock("@/components/ui/Badge", () => ({
	Badge: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));

vi.mock("@/lib/use-exercise-lookups", () => ({
	useExerciseLookups: () => ({
		getCategoryName: mockGetCategoryName,
		getEquipmentName: mockGetEquipmentName,
		getMuscleGroupNames: mockGetMuscleGroupNames,
	}),
}));

describe("ExerciseCard", () => {
	beforeEach(() => {
		mockGetCategoryName.mockReturnValue("body weight");
		mockGetEquipmentName.mockReturnValue("barbell");
		mockGetMuscleGroupNames.mockReturnValue([
			"chest",
			"triceps",
			"shoulders",
			"back",
		]);
	});

	it("renders summary details and opens the detail modal when clicked", async () => {
		const screen = await render(
			<ExerciseCard
				exercise={createExercise({
					id: "exercise-1",
					name: "Bench Press",
					categoryId: "category-1",
					equipmentId: "equipment-1",
					primaryMuscleIds: ["muscle-1"],
					level: "intermediate",
					imageUrl: "/bench.jpg",
				})}
			/>,
		);

		await expect
			.element(screen.getByRole("img", { name: "Bench Press" }))
			.toBeInTheDocument();
		await expect.element(screen.getByText("Body Weight")).toBeInTheDocument();
		await expect.element(screen.getByText("Barbell")).toBeInTheDocument();
		await expect.element(screen.getByText("Intermediate")).toBeInTheDocument();
		await expect.element(screen.getByText("+1")).toBeInTheDocument();

		await userEvent.click(screen.getByRole("button", { name: /Bench Press/i }));

		await expect
			.element(screen.getByText("exercise detail open"))
			.toBeInTheDocument();
	});

	it("renders the fallback icon and omits secondary metadata when the exercise is minimal", async () => {
		mockGetEquipmentName.mockReturnValue(undefined);
		mockGetMuscleGroupNames.mockReturnValue([]);

		const screen = await render(
			<ExerciseCard
				exercise={createExercise({
					id: "exercise-2",
					name: "Push Up",
					categoryId: "category-1",
					primaryMuscleIds: [],
				})}
			/>,
		);

		await expect.element(screen.getByText("Push Up")).toBeInTheDocument();
		await expect.element(screen.getByText("Body Weight")).toBeInTheDocument();
		await expect.element(screen.getByText("Barbell")).not.toBeInTheDocument();
		await expect
			.element(screen.getByText("Intermediate"))
			.not.toBeInTheDocument();
	});

	it("closes the detail modal when the modal requests to close", async () => {
		const screen = await render(
			<ExerciseCard
				exercise={createExercise({
					id: "exercise-3",
					name: "Incline Press",
					categoryId: "category-1",
					primaryMuscleIds: ["muscle-1"],
				})}
			/>,
		);

		await userEvent.click(
			screen.getByRole("button", { name: /Incline Press/i }),
		);
		await userEvent.click(screen.getByRole("button", { name: "Close detail" }));

		await expect
			.element(screen.getByText("exercise detail open"))
			.not.toBeInTheDocument();
	});

	it("renders a Custom badge only when createdByUserId is set", async () => {
		const globalScreen = await render(
			<ExerciseCard
				exercise={createExercise({
					id: "exercise-global",
					name: "Barbell Row",
					categoryId: "category-1",
					primaryMuscleIds: ["muscle-1"],
					createdByUserId: null,
					imageUrl: null,
				})}
			/>,
		);
		await expect
			.element(globalScreen.getByText("Custom"))
			.not.toBeInTheDocument();

		const customScreen = await render(
			<ExerciseCard
				exercise={createExercise({
					id: "exercise-custom",
					name: "My Landmine Row",
					categoryId: "category-1",
					primaryMuscleIds: ["muscle-1"],
					createdByUserId: "user-1",
					imageUrl: null,
				})}
			/>,
		);
		await expect.element(customScreen.getByText("Custom")).toBeInTheDocument();
	});
});
