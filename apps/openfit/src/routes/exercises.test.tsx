import { createContext, type ReactNode, useContext } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import ExercisesRoute from "./exercises";

const mockFetchNextPage = vi.fn();
const mockUseAuth = vi.fn();
const mockUseCategories = vi.fn();
const mockUseEquipment = vi.fn();
const mockUseExercises = vi.fn();
const mockUseGym = vi.fn();
const mockUseGyms = vi.fn();
const mockUseInView = vi.fn();
const mockUseMuscleGroups = vi.fn();
const mockUseUserProfile = vi.fn();

const SelectValueContext = createContext<(value: string) => void>(() => {});

vi.mock("@/components/exercises/exercise-card", () => ({
	ExerciseCard: ({ exercise }: { exercise: { id: string; name: string } }) => (
		<div data-testid="exercise-card">{exercise.name}</div>
	),
}));

vi.mock("@/components/exercises/custom-exercise-modal", () => ({
	CustomExerciseModal: ({
		open,
		onClose,
	}: {
		open: boolean;
		onClose: () => void;
	}) =>
		open ? (
			<div>
				<span>Custom exercise modal open</span>
				<button type="button" onClick={onClose}>
					Close custom modal
				</button>
			</div>
		) : null,
}));

vi.mock("@/components/ui/button", () => ({
	Button: ({
		children,
		onClick,
		...props
	}: {
		children: ReactNode;
		onClick?: () => void;
		[key: string]: unknown;
	}) => (
		<button type="button" onClick={onClick} {...props}>
			{children}
		</button>
	),
}));

vi.mock("@/components/ui/input", () => ({
	Input: ({
		value,
		onChange,
		...props
	}: {
		value: string;
		onChange: (event: { target: { value: string } }) => void;
		[key: string]: unknown;
	}) => (
		<input
			aria-label="Search exercises"
			value={value}
			onChange={onChange}
			{...props}
		/>
	),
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

vi.mock("@/components/providers/auth-provider", () => ({
	useAuth: () => mockUseAuth(),
}));

vi.mock("@/hooks", () => ({
	useCategories: () => mockUseCategories(),
	useEquipment: () => mockUseEquipment(),
	useExercises: (...args: unknown[]) => mockUseExercises(...args),
	useGym: (...args: unknown[]) => mockUseGym(...args),
	useGyms: (...args: unknown[]) => mockUseGyms(...args),
	useInView: () => mockUseInView(),
	useMuscleGroups: () => mockUseMuscleGroups(),
	useUserProfile: (...args: unknown[]) => mockUseUserProfile(...args),
}));

describe("exercises route", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockUseAuth.mockReturnValue({ isAuthenticated: false, isLoading: false });
		mockUseGyms.mockReturnValue({ data: [] });
		mockUseGym.mockReturnValue({ data: undefined });
		mockUseUserProfile.mockReturnValue({ data: undefined });
		mockUseCategories.mockReturnValue({
			data: [{ id: "category-1", name: "Back" }],
		});
		mockUseEquipment.mockReturnValue({
			data: [{ id: "equipment-1", name: "Barbell" }],
		});
		mockUseMuscleGroups.mockReturnValue({
			data: [{ id: "muscle-1", name: "Lats" }],
		});
		mockUseInView.mockReturnValue({ ref: vi.fn(), inView: false });
		mockUseExercises.mockReturnValue({
			data: { pages: [] },
			isLoading: false,
			fetchNextPage: mockFetchNextPage,
			hasNextPage: false,
			isFetchingNextPage: false,
		});
	});

	it("shows a loading skeleton while exercises are pending", async () => {
		mockUseExercises.mockReturnValue({
			data: undefined,
			isLoading: true,
			fetchNextPage: mockFetchNextPage,
			hasNextPage: false,
			isFetchingNextPage: false,
		});

		const screen = await render(<ExercisesRoute.options.component />);

		await vi.waitFor(() => {
			expect(screen.container.querySelector(".animate-pulse")).not.toBeNull();
		});
	});

	it("renders the empty library state when no exercises exist", async () => {
		const screen = await render(<ExercisesRoute.options.component />);

		await expect
			.element(screen.getByText("No exercises available"))
			.toBeInTheDocument();
		await expect
			.element(
				screen.getByText(
					"Exercise library is empty. Contact your administrator to seed the exercise database.",
				),
			)
			.toBeInTheDocument();
	});

	it("renders exercises and fetches the next page when the sentinel is visible", async () => {
		mockUseExercises.mockReturnValue({
			data: {
				pages: [
					{
						page: [
							{ id: "exercise-1", name: "Barbell Row" },
							{ id: "exercise-2", name: "Bench Press" },
						],
					},
				],
			},
			isLoading: false,
			fetchNextPage: mockFetchNextPage,
			hasNextPage: true,
			isFetchingNextPage: false,
		});
		mockUseInView.mockReturnValue({ ref: vi.fn(), inView: true });

		const screen = await render(<ExercisesRoute.options.component />);

		await expect
			.element(screen.getByText("2 exercises total"))
			.toBeInTheDocument();
		await expect.element(screen.getByText("Barbell Row")).toBeInTheDocument();
		await expect.element(screen.getByText("Bench Press")).toBeInTheDocument();

		await vi.waitFor(() => {
			expect(mockFetchNextPage).toHaveBeenCalledTimes(1);
		});
	});

	it("shows search results empty state when the search input has no matches", async () => {
		const screen = await render(<ExercisesRoute.options.component />);

		await screen.getByLabelText("Search exercises").fill("missing");

		await vi.waitFor(() => {
			expect(mockUseExercises).toHaveBeenLastCalledWith(
				expect.objectContaining({ search: "missing" }),
			);
		});
		await expect
			.element(screen.getByText("No exercises found"))
			.toBeInTheDocument();
		await expect
			.element(screen.getByText('No exercises match "missing"'))
			.toBeInTheDocument();
		expect(mockFetchNextPage).not.toHaveBeenCalled();
	});

	it("combines search with filters and supports infinite scroll while searching", async () => {
		mockUseExercises.mockReturnValue({
			data: {
				pages: [
					{
						page: [{ id: "exercise-1", name: "Barbell Press" }],
					},
				],
			},
			isLoading: false,
			fetchNextPage: mockFetchNextPage,
			hasNextPage: true,
			isFetchingNextPage: false,
		});
		mockUseInView.mockReturnValue({ ref: vi.fn(), inView: true });

		const screen = await render(<ExercisesRoute.options.component />);

		await screen.getByLabelText("Search exercises").fill("press");
		await userEvent.click(screen.getByRole("button", { name: "Barbell" }));
		await userEvent.click(screen.getByRole("button", { name: "Beginner" }));
		await userEvent.click(screen.getByRole("button", { name: "Back" }));
		await userEvent.click(screen.getByRole("button", { name: "Lats" }));

		await vi.waitFor(() => {
			expect(mockUseExercises).toHaveBeenLastCalledWith({
				search: "press",
				equipmentId: "equipment-1",
				equipmentIds: undefined,
				level: "beginner",
				categoryId: "category-1",
				primaryMuscleId: "muscle-1",
			});
		});

		await expect
			.element(screen.getByText("1 exercise found"))
			.toBeInTheDocument();
		await expect.element(screen.getByText("Barbell Press")).toBeInTheDocument();
		await vi.waitFor(() => {
			expect(mockFetchNextPage).toHaveBeenCalled();
		});
	});

	it("applies filters and clears them from the empty state", async () => {
		mockUseExercises.mockReturnValue({
			data: { pages: [] },
			isLoading: false,
			fetchNextPage: mockFetchNextPage,
			hasNextPage: false,
			isFetchingNextPage: false,
		});

		const screen = await render(<ExercisesRoute.options.component />);

		await userEvent.click(screen.getByRole("button", { name: "Beginner" }));

		await vi.waitFor(() => {
			expect(mockUseExercises).toHaveBeenLastCalledWith(
				expect.objectContaining({ level: "beginner" }),
			);
		});

		await expect
			.element(screen.getByRole("button", { name: "Clear filters" }).nth(0))
			.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Clear filters" }).nth(0),
		);

		await vi.waitFor(() => {
			expect(mockUseExercises).toHaveBeenLastCalledWith(
				expect.objectContaining({
					equipmentId: undefined,
					equipmentIds: undefined,
					level: undefined,
					categoryId: undefined,
					primaryMuscleId: undefined,
				}),
			);
		});
	});

	it("hides the gym filter when unauthenticated or when the user has no gyms", async () => {
		const screen = await render(<ExercisesRoute.options.component />);

		expect(mockUseGyms).toHaveBeenCalledWith({ enabled: false });
		expect(mockUseUserProfile).toHaveBeenCalledWith({ enabled: false });
		expect(mockUseGym).toHaveBeenCalledWith(undefined);
		await expect.element(screen.getByText("Gym")).not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "All Equipment" }))
			.not.toBeInTheDocument();
	});

	it("renders the My Gym filter for authenticated users with gyms and forwards equipmentIds", async () => {
		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		mockUseGyms.mockReturnValue({
			data: [
				{ id: "gym-1", name: "Home Gym" },
				{ id: "gym-2", name: "Commercial Gym" },
			],
		});
		mockUseUserProfile.mockReturnValue({
			data: { id: "profile-1", defaultGymId: "gym-1" },
		});
		mockUseGym.mockImplementation((gymId: string | undefined) => {
			if (gymId === "gym-1") {
				return {
					data: {
						id: "gym-1",
						name: "Home Gym",
						equipmentIds: ["equipment-1", "equipment-2"],
					},
				};
			}
			if (gymId === "gym-2") {
				return {
					data: {
						id: "gym-2",
						name: "Commercial Gym",
						equipmentIds: ["equipment-3"],
					},
				};
			}
			return { data: undefined };
		});

		const screen = await render(<ExercisesRoute.options.component />);

		expect(mockUseGyms).toHaveBeenCalledWith({ enabled: true });
		expect(mockUseUserProfile).toHaveBeenCalledWith({ enabled: true });
		await expect.element(screen.getByText("Gym")).toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "Home Gym (Default)" }))
			.toBeInTheDocument();
		await expect
			.element(screen.getByRole("button", { name: "Commercial Gym" }))
			.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Home Gym (Default)" }),
		);

		await vi.waitFor(() => {
			expect(mockUseGym).toHaveBeenLastCalledWith("gym-1");
			expect(mockUseExercises).toHaveBeenLastCalledWith(
				expect.objectContaining({
					equipmentIds: ["equipment-1", "equipment-2"],
				}),
			);
		});

		await userEvent.click(
			screen.getByRole("button", { name: "All Equipment" }),
		);

		await vi.waitFor(() => {
			expect(mockUseGym).toHaveBeenLastCalledWith(undefined);
			expect(mockUseExercises).toHaveBeenLastCalledWith(
				expect.objectContaining({
					equipmentIds: undefined,
				}),
			);
		});

		await userEvent.click(
			screen.getByRole("button", { name: "Commercial Gym" }),
		);
		await vi.waitFor(() => {
			expect(mockUseExercises).toHaveBeenLastCalledWith(
				expect.objectContaining({
					equipmentIds: ["equipment-3"],
				}),
			);
		});

		await userEvent.click(
			screen.getByRole("button", { name: "Clear filters" }).nth(0),
		);
		await vi.waitFor(() => {
			expect(mockUseExercises).toHaveBeenLastCalledWith(
				expect.objectContaining({
					equipmentIds: undefined,
				}),
			);
		});
	});

	it("shows New Exercise button only when authenticated and opens CustomExerciseModal", async () => {
		const guestScreen = await render(<ExercisesRoute.options.component />);
		await expect
			.element(guestScreen.getByRole("button", { name: "New Exercise" }))
			.not.toBeInTheDocument();

		mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false });
		const authedScreen = await render(<ExercisesRoute.options.component />);
		await userEvent.click(
			authedScreen.getByRole("button", { name: "New Exercise" }),
		);
		await expect
			.element(authedScreen.getByText("Custom exercise modal open"))
			.toBeInTheDocument();
		await userEvent.click(
			authedScreen.getByRole("button", { name: "Close custom modal" }),
		);
		await expect
			.element(authedScreen.getByText("Custom exercise modal open"))
			.not.toBeInTheDocument();
	});
});
