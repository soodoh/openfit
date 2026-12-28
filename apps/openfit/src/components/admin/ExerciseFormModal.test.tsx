import {
	createContext,
	type ReactEventHandler,
	type ReactNode,
	useContext,
} from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import {
	useAdminCategories,
	useAdminEquipment,
	useAdminMuscleGroups,
} from "@/hooks/queries/use-admin";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
} from "@/test/fetch";
import { createAdminExercise, createExerciseSummary } from "@/test/fixtures";
import { createTestQueryWrapper } from "@/test/query-client";
import { queryResult } from "@/test/query-result";
import { ExerciseFormModal } from "./ExerciseFormModal";

type Hooks = typeof import("@/hooks");

const mockCreateExercise = vi.fn();
const mockUpdateExercise = vi.fn();
const mockUploadFile = vi.fn();
const mockAddFiles = vi.fn();
const mockRemoveImage = vi.fn();
const mockResetImages = vi.fn();

const benchPress = createAdminExercise({
	id: "exercise-1",
	name: "Bench Press",
	equipmentId: "equipment-1",
	categoryId: "category-1",
	level: "intermediate",
	force: "push",
	mechanic: "compound",
	primaryMuscleIds: ["muscle-1"],
	secondaryMuscleIds: ["muscle-2"],
	instructions: ["Set up", "Drive up"],
});

let imageSeed = [
	{ type: "existing" as const, url: "/existing.jpg" },
	{
		type: "new" as const,
		file: new File(["image"], "new.jpg", { type: "image/jpeg" }),
		url: "blob:new",
	},
];
type Seed = Array<{ id: string; name: string; retired?: boolean }>;
let adminDataSeed: Record<"equipment" | "categories" | "muscleGroups", Seed> = {
	equipment: [{ id: "equipment-1", name: "Barbell" }],
	categories: [{ id: "category-1", name: "Chest" }],
	muscleGroups: [
		{ id: "muscle-1", name: "Pectorals" },
		{ id: "muscle-2", name: "Delts" },
	],
};
const lookups = vi.hoisted(() => ({
	useAdminCategories: vi.fn<Hooks["useAdminCategories"]>(),
	useAdminEquipment: vi.fn<Hooks["useAdminEquipment"]>(),
	useAdminMuscleGroups: vi.fn<Hooks["useAdminMuscleGroups"]>(),
	useExerciseSearch: vi.fn<Hooks["useExerciseSearch"]>(),
}));
type Screen = Awaited<ReturnType<typeof render>>;

const button = (screen: Screen, name: string) =>
	screen.getByRole("button", { name, exact: true });
const nameField = (screen: Screen) =>
	screen.getByRole("textbox", { name: "Name *" });
const steps = (screen: Screen) =>
	screen.getByPlaceholder("Enter instruction step");

/** Fills the fields a new exercise requires, up to and including `last`. */
async function fillRequired(
	screen: Screen,
	last: "name" | "category" | "primary" = "primary",
) {
	await nameField(screen).fill("Bench Press");
	if (last === "name") return;
	await button(screen, "Chest").click();
	if (last === "category") return;
	await button(screen, "Pectorals").first().click();
}

vi.mock("@unpic/react", () => ({
	Image: ({
		src,
		alt,
		onError,
	}: {
		src?: string;
		alt: string;
		onError?: ReactEventHandler<HTMLImageElement>;
	}) => <img alt={alt} data-src={src} onError={onError} />,
}));

vi.mock("@/components/ui/Dialog", () => ({
	Dialog: ({ open, children }: { open: boolean; children: ReactNode }) =>
		open ? <div>{children}</div> : null,
	DialogBody: ({ children }: { children: ReactNode }) => <div>{children}</div>,
	DialogContent: ({
		children,
		dirty,
	}: {
		children: ReactNode;
		dirty?: boolean;
	}) => (
		<div role="dialog" data-dirty={dirty}>
			{children}
		</div>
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

const selectChangeContext = createContext<
	((value: string) => void) | undefined
>(undefined);

vi.mock("@/components/ui/Select", () => ({
	Select: ({
		children,
		onValueChange,
	}: {
		children: ReactNode;
		onValueChange?: (value: string) => void;
	}) => (
		<selectChangeContext.Provider value={onValueChange}>
			<div>{children}</div>
		</selectChangeContext.Provider>
	),
	SelectContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	SelectItem: ({ children, value }: { children: ReactNode; value: string }) => {
		const onValueChange = useContext(selectChangeContext);
		return (
			<button type="button" onClick={() => onValueChange?.(value)}>
				{children}
			</button>
		);
	},
	SelectTrigger: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	SelectValue: () => null,
}));

vi.mock("@/components/ui/Popover", () => ({
	Popover: ({ children }: { children: ReactNode }) => <div>{children}</div>,
	PopoverContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	PopoverTrigger: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
}));

vi.mock("@/components/ui/Command", () => ({
	Command: ({ children }: { children: ReactNode }) => <div>{children}</div>,
	CommandEmpty: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	CommandGroup: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	CommandInput: () => <input aria-label="Search muscles" />,
	CommandItem: ({
		children,
		onSelect,
	}: {
		children: ReactNode;
		onSelect?: () => void;
	}) => (
		<button type="button" onClick={() => onSelect?.()}>
			{children}
		</button>
	),
	CommandList: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/ui/Badge", () => ({
	Badge: ({
		children,
		onClick,
	}: {
		children: ReactNode;
		onClick?: () => void;
	}) => (
		<button type="button" onClick={onClick}>
			{children}
		</button>
	),
}));

vi.mock("./use-exercise-image-queue", () => ({
	useExerciseImageQueue: () => ({
		images: imageSeed,
		addFiles: mockAddFiles,
		removeImage: mockRemoveImage,
		resetImages: mockResetImages,
	}),
}));

vi.mock("@/hooks", () => ({
	useAdminCategories: lookups.useAdminCategories,
	useAdminCreateExercise: () => ({
		mutateAsync: mockCreateExercise,
	}),
	useAdminEquipment: lookups.useAdminEquipment,
	useAdminMuscleGroups: lookups.useAdminMuscleGroups,
	useAdminUpdateExercise: () => ({
		mutateAsync: mockUpdateExercise,
	}),
	useExerciseSearch: lookups.useExerciseSearch,
	useUploadFile: () => ({
		mutateAsync: mockUploadFile,
	}),
}));

describe("ExerciseFormModal", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		lookups.useAdminCategories.mockImplementation(() =>
			queryResult.loaded(adminDataSeed.categories),
		);
		lookups.useAdminEquipment.mockImplementation(() =>
			queryResult.loaded(adminDataSeed.equipment),
		);
		lookups.useAdminMuscleGroups.mockImplementation(() =>
			queryResult.loaded(adminDataSeed.muscleGroups),
		);
		lookups.useExerciseSearch.mockImplementation(() =>
			queryResult.loaded([createExerciseSummary({ id: "dip", name: "Dip" })]),
		);
		imageSeed = [
			{ type: "existing", url: "/existing.jpg" },
			{
				type: "new",
				file: new File(["image"], "new.jpg", { type: "image/jpeg" }),
				url: "blob:new",
			},
		];
		adminDataSeed = {
			equipment: [{ id: "equipment-1", name: "Barbell" }],
			categories: [{ id: "category-1", name: "Chest" }],
			muscleGroups: [
				{ id: "muscle-1", name: "Pectorals" },
				{ id: "muscle-2", name: "Delts" },
			],
		};
		mockCreateExercise.mockResolvedValue(undefined);
		mockUpdateExercise.mockResolvedValue(undefined);
		mockUploadFile.mockResolvedValue("/uploaded/new.jpg");
		mockAddFiles.mockClear();
		mockRemoveImage.mockClear();
		mockResetImages.mockClear();
	});

	it("shows a loading state while exercise metadata is still loading", async () => {
		lookups.useAdminCategories.mockReturnValue(queryResult.loading());
		lookups.useAdminEquipment.mockReturnValue(queryResult.loading());
		lookups.useAdminMuscleGroups.mockReturnValue(queryResult.loading());

		const screen = await render(
			<ExerciseFormModal open onClose={vi.fn()} exercise={undefined} />,
		);

		await expect.element(screen.getByText("Name *")).not.toBeInTheDocument();
		await expect.element(screen.getByText("Add Exercise")).toBeInTheDocument();
	});

	describe("when lookups fail to load", () => {
		type Lookup = keyof typeof adminDataSeed;
		const loadError =
			"Couldn’t load the categories, equipment and muscle groups this form needs.";
		const fail = async () => createJsonErrorResponse("Failed", { status: 500 });
		const succeed = async (lookup: Lookup) =>
			createJsonSuccessResponse({
				items: adminDataSeed[lookup],
				total: adminDataSeed[lookup].length,
				page: 1,
				pageSize: 100,
			});
		const respond = vi.fn<(lookup: Lookup) => Promise<Response>>();

		beforeEach(() => {
			lookups.useAdminCategories.mockImplementation(useAdminCategories);
			lookups.useAdminEquipment.mockImplementation(useAdminEquipment);
			lookups.useAdminMuscleGroups.mockImplementation(useAdminMuscleGroups);
			vi.stubGlobal("fetch", (url: string) =>
				respond(
					new URL(url, "http://localhost").searchParams.get("type") as Lookup,
				),
			);
		});

		afterEach(() => {
			vi.unstubAllGlobals();
		});

		async function renderFailed(...failing: Lookup[]) {
			respond.mockImplementation((lookup) =>
				failing.includes(lookup) ? fail() : succeed(lookup),
			);
			const { wrapper } = createTestQueryWrapper();
			const screen = await render(
				<ExerciseFormModal open onClose={vi.fn()} exercise={undefined} />,
				{ wrapper },
			);
			await expect.element(screen.getByText(loadError)).toBeVisible();
			await vi.waitFor(() => expect(respond).toHaveBeenCalledTimes(3));
			respond.mockClear();
			return { screen, retry: screen.getByRole("button", { name: "Retry" }) };
		}

		it("explains a failed lookup inline and retries only what failed", async () => {
			const { screen, retry } = await renderFailed(
				"categories",
				"muscleGroups",
			);
			await expect.element(screen.getByText("Name *")).not.toBeInTheDocument();
			await expect
				.element(screen.getByRole("button", { name: "Create" }))
				.toBeDisabled();

			await userEvent.click(retry);

			expect(respond.mock.calls).toEqual([["categories"], ["muscleGroups"]]);
		});

		it("keeps the pressed retry while it loads, then moves focus into the form", async () => {
			const { screen, retry } = await renderFailed("categories");
			const categories = Promise.withResolvers<Response>();
			respond.mockImplementation(() => categories.promise);

			await userEvent.click(retry);

			await expect.element(retry).toHaveAttribute("aria-disabled", "true");
			await expect.element(retry).toHaveFocus();
			await expect.element(screen.getByText(loadError)).not.toBeInTheDocument();

			categories.resolve(await succeed("categories"));

			await expect.element(nameField(screen)).toHaveFocus();
			await expect.element(retry).not.toBeInTheDocument();
			await expect
				.element(screen.getByRole("button", { name: "Create" }))
				.toBeEnabled();
		});

		it("offers the focused retry again when it fails", async () => {
			const { screen, retry } = await renderFailed("equipment");

			await userEvent.click(retry);

			await vi.waitFor(() =>
				expect(respond.mock.calls).toEqual([["equipment"]]),
			);
			await expect.element(screen.getByText(loadError)).toBeVisible();
			await expect.element(retry).toHaveAttribute("aria-disabled", "false");
			await expect.element(retry).toHaveFocus();
		});
	});

	it("shows a no-preview placeholder for blank image entries and ignores empty file selections", async () => {
		imageSeed = [
			{
				type: "new",
				file: undefined as never,
				url: undefined as never,
			},
		];

		const screen = await render(
			<ExerciseFormModal open onClose={vi.fn()} exercise={undefined} />,
		);

		await expect.element(screen.getByText("No preview")).toBeInTheDocument();

		const fileInputEl =
			screen.container.querySelector<HTMLInputElement>('input[type="file"]');
		if (!fileInputEl) {
			throw new Error("Expected file input to exist");
		}
		const fileInput = page.elementLocator(fileInputEl);
		await expect.element(fileInput).toBeInTheDocument();

		// Simulate change event with no files selected
		fileInputEl.dispatchEvent(new Event("change", { bubbles: true }));

		expect(mockAddFiles).not.toHaveBeenCalled();
	});

	it("shows edit mode copy, then upload progress while an image uploads", async () => {
		let finishUpload = (_path: string) => {};
		mockUploadFile.mockReturnValueOnce(
			new Promise<string>((resolve) => {
				finishUpload = resolve;
			}),
		);
		const onClose = vi.fn();

		const screen = await render(
			<ExerciseFormModal open onClose={onClose} exercise={benchPress} />,
		);

		await expect.element(screen.getByText("Edit Exercise")).toBeInTheDocument();
		await expect
			.element(screen.getByText("Update exercise details"))
			.toBeInTheDocument();
		await button(screen, "Save Changes").click();
		await expect
			.element(button(screen, "Uploading images (0/1)..."))
			.toBeDisabled();

		// An edit made during the upload is not part of what was submitted.
		await nameField(screen).fill("Edited too late");
		expect(mockUpdateExercise).not.toHaveBeenCalled();
		finishUpload("/uploaded/new.jpg");

		await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
		expect(mockUpdateExercise).toHaveBeenCalledWith({
			id: "exercise-1",
			imageUrls: ["/existing.jpg", "/uploaded/new.jpg"],
		});
	});

	it("shows validation errors before submitting", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<ExerciseFormModal open onClose={onClose} exercise={undefined} />,
		);

		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		await expect
			.element(screen.getByText("Exercise name is required"))
			.toBeInTheDocument();
		expect(mockCreateExercise).not.toHaveBeenCalled();
		expect(mockUpdateExercise).not.toHaveBeenCalled();
		expect(mockUploadFile).not.toHaveBeenCalled();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("removes the chosen instruction row and keeps a single row", async () => {
		const screen = await render(
			<ExerciseFormModal open onClose={vi.fn()} exercise={benchPress} />,
		);

		expect(steps(screen)).toHaveLength(2);

		const removeButtons = () =>
			screen.container.querySelectorAll("button.shrink-0");
		expect(removeButtons()).toHaveLength(2);

		await userEvent.click(removeButtons()[0]);

		expect(steps(screen)).toHaveLength(1);
		await expect.element(steps(screen)).toHaveValue("Drive up");
		await expect.poll(() => removeButtons().length).toBe(0);
	});

	it("updates instruction text and opens the file picker", async () => {
		const clickSpy = vi
			.spyOn(HTMLInputElement.prototype, "click")
			.mockImplementation(() => {});

		const screen = await render(
			<ExerciseFormModal open onClose={vi.fn()} exercise={undefined} />,
		);

		await screen
			.getByPlaceholder("Enter instruction step")
			.fill("Brace the core");
		await expect
			.element(screen.getByPlaceholder("Enter instruction step"))
			.toHaveValue("Brace the core");

		await userEvent.click(screen.getByRole("button", { name: "Add Step" }));
		expect(screen.getByPlaceholder("Enter instruction step")).toHaveLength(2);

		await userEvent.click(screen.getByRole("button", { name: "Add Images" }));
		expect(clickSpy).toHaveBeenCalledTimes(1);

		clickSpy.mockRestore();
	});

	it("validates category and primary muscle requirements in order", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<ExerciseFormModal open onClose={onClose} exercise={undefined} />,
		);

		await fillRequired(screen, "name");
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		await expect
			.element(screen.getByText("Category is required"))
			.toBeInTheDocument();
		expect(mockCreateExercise).not.toHaveBeenCalled();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("requires at least one primary muscle when the rest of the form is valid", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<ExerciseFormModal open onClose={onClose} exercise={undefined} />,
		);

		await fillRequired(screen, "category");
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		await expect
			.element(screen.getByText("At least one primary muscle is required"))
			.toBeInTheDocument();
		expect(mockCreateExercise).not.toHaveBeenCalled();
		expect(mockUpdateExercise).not.toHaveBeenCalled();
		expect(mockUploadFile).not.toHaveBeenCalled();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("creates a new exercise from its controls and closes on success", async () => {
		imageSeed = [];
		const onClose = vi.fn();

		const screen = await render(
			<ExerciseFormModal open onClose={onClose} exercise={undefined} />,
		);

		await fillRequired(screen);
		await button(screen, "Barbell").click();
		await button(screen, "Intermediate").click();
		await button(screen, "Push").click();
		await button(screen, "Compound").click();
		// The secondary list comes after the primary one.
		await button(screen, "Delts").last().click();
		await steps(screen).fill(" Set up ");
		await button(screen, "Add Step").click();
		await button(screen, "Create").click();

		await vi.waitFor(() => {
			expect(mockCreateExercise).toHaveBeenCalledWith({
				name: "Bench Press",
				equipmentId: "equipment-1",
				categoryId: "category-1",
				level: "intermediate",
				force: "push",
				mechanic: "compound",
				loadType: "external",
				primaryMuscleIds: ["muscle-1"],
				secondaryMuscleIds: ["muscle-2"],
				instructions: ["Set up"],
				imageUrls: [],
			});
		});
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("uploads new images and submits the update flow with cleaned instructions", async () => {
		const onClose = vi.fn();

		const screen = await render(
			<ExerciseFormModal open onClose={onClose} exercise={benchPress} />,
		);

		await steps(screen).first().fill("  Set up tight  ");
		await button(screen, "Add Step").click();
		await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));

		await vi.waitFor(() => {
			expect(mockUploadFile).toHaveBeenCalledTimes(1);
		});
		expect(mockUploadFile).toHaveBeenCalledWith(imageSeed[1].file);
		expect(mockUpdateExercise).toHaveBeenCalledWith({
			id: "exercise-1",
			instructions: ["Set up tight", "Drive up"],
			imageUrls: ["/existing.jpg", "/uploaded/new.jpg"],
		});
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("surfaces non-error update failures with the generic fallback", async () => {
		mockUpdateExercise.mockRejectedValueOnce("update failed");
		imageSeed = [];
		const onClose = vi.fn();

		const screen = await render(
			<ExerciseFormModal open onClose={onClose} exercise={benchPress} />,
		);

		await nameField(screen).fill("Paused Bench Press");
		await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));

		await expect
			.element(screen.getByText("Failed to update exercise"))
			.toBeInTheDocument();
		expect(mockUploadFile).not.toHaveBeenCalled();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("surfaces create errors without closing the modal", async () => {
		mockCreateExercise.mockRejectedValueOnce(new Error("create failed"));
		imageSeed = [];
		const onClose = vi.fn();

		const screen = await render(
			<ExerciseFormModal open onClose={onClose} exercise={undefined} />,
		);

		await fillRequired(screen);
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		await expect.element(screen.getByText("create failed")).toBeInTheDocument();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("surfaces non-error create failures with the generic fallback", async () => {
		mockCreateExercise.mockRejectedValueOnce("create failed");
		imageSeed = [];

		const screen = await render(
			<ExerciseFormModal open onClose={vi.fn()} exercise={undefined} />,
		);

		await fillRequired(screen);
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		await expect
			.element(screen.getByText("Failed to create exercise"))
			.toBeInTheDocument();
	});

	it("adds uploaded files through the image queue and clears the file input", async () => {
		const screen = await render(
			<ExerciseFormModal open onClose={vi.fn()} exercise={undefined} />,
		);
		const file = new File(["image"], "extra.jpg", { type: "image/jpeg" });
		const fileInputEl = screen.container.querySelector('input[type="file"]');
		expect(fileInputEl).toBeTruthy();
		const fileInput = page.elementLocator(fileInputEl as Element);

		await expect.element(fileInput).toBeInTheDocument();
		await userEvent.upload(fileInput, file);

		expect(mockAddFiles).toHaveBeenCalledWith([file]);
	});

	it("removes existing images from the queue", async () => {
		const screen = await render(
			<ExerciseFormModal open onClose={vi.fn()} exercise={undefined} />,
		);

		const removeButtons = screen.container.querySelectorAll(
			"button.absolute.top-1.right-1",
		);

		expect(removeButtons).toHaveLength(2);
		await userEvent.click(removeButtons[0]);

		expect(mockRemoveImage).toHaveBeenCalledWith(0);
	});

	it("replaces a failed image preview with a dumbbell placeholder while keeping the tile and remove action interactive", async () => {
		const screen = await render(
			<ExerciseFormModal open onClose={vi.fn()} exercise={undefined} />,
		);

		const firstImg = screen.getByRole("img", { name: "Exercise image 1" });
		const secondImg = screen.getByRole("img", { name: "Exercise image 2" });
		await expect.element(firstImg).toHaveAttribute("data-src", "/existing.jpg");
		await expect.element(secondImg).toHaveAttribute("data-src", "blob:new");

		secondImg.element().dispatchEvent(new Event("error"));

		await expect.element(secondImg).not.toBeInTheDocument();
		await expect.element(firstImg).toBeInTheDocument();
		await expect.element(screen.getByText("New")).toBeVisible();

		const removeSecond = screen.getByRole("button", {
			name: "Remove image 2",
		});
		const secondTile = removeSecond.element().parentElement;
		expect(
			secondTile
				?.querySelector("svg.lucide-dumbbell")
				?.getAttribute("aria-hidden"),
		).toBe("true");

		await userEvent.click(removeSecond);
		expect(mockRemoveImage).toHaveBeenCalledWith(1);

		firstImg.element().dispatchEvent(new Event("error"));

		await expect.element(firstImg).not.toBeInTheDocument();
		const removeFirst = screen.getByRole("button", {
			name: "Remove image 1",
		});
		expect(
			removeFirst.element().parentElement?.querySelector("svg.lucide-dumbbell"),
		).not.toBeNull();
		await userEvent.click(removeFirst);
		expect(mockRemoveImage).toHaveBeenCalledWith(0);
	});

	it("moves and removes muscles through the lists and chips", async () => {
		imageSeed = [];
		const screen = await render(
			<ExerciseFormModal open onClose={vi.fn()} exercise={benchPress} />,
		);

		// In page order: primary list, primary chips, secondary list, secondary chips.
		const primaryOption = (name: string) => button(screen, name).first();
		const primaryChip = (name: string) => button(screen, name).nth(1);
		const secondaryOption = (name: string) => button(screen, name).last();
		const secondaryChip = (name: string) => button(screen, name).last();

		await primaryOption("Delts").click();
		await expect.element(screen.getByText("2 selected")).toBeVisible();
		await expect
			.element(screen.getByText("Select secondary muscles"))
			.toBeVisible();
		await primaryChip("Pectorals").click();
		await expect.element(screen.getByText("1 selected")).toBeVisible();
		await secondaryOption("Pectorals").click();
		await expect.element(screen.getByText("1 selected")).toHaveLength(2);
		await secondaryChip("Pectorals").click();
		await expect
			.element(screen.getByText("Select secondary muscles"))
			.toBeVisible();
		await button(screen, "Save Changes").click();

		await vi.waitFor(() => {
			expect(mockUpdateExercise).toHaveBeenCalledWith(
				expect.objectContaining({
					primaryMuscleIds: ["muscle-2"],
					secondaryMuscleIds: [],
				}),
			);
		});
	});

	it("sends null for Equipment, Force, and Mechanic when cleared to None on edit", async () => {
		imageSeed = [];
		const onClose = vi.fn();

		const screen = await render(
			<ExerciseFormModal open onClose={onClose} exercise={benchPress} />,
		);

		const noneButtons = screen.getByRole("button", { name: "None" });
		expect(noneButtons).toHaveLength(3);
		await userEvent.click(noneButtons.nth(0));
		await userEvent.click(noneButtons.nth(1));
		await userEvent.click(noneButtons.nth(2));

		await userEvent.click(screen.getByRole("button", { name: "Save Changes" }));

		await vi.waitFor(() => {
			expect(mockUpdateExercise).toHaveBeenCalledWith({
				id: "exercise-1",
				equipmentId: null,
				force: null,
				mechanic: null,
			});
		});
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("sends null for Equipment, Force, and Mechanic when creating without them", async () => {
		imageSeed = [];
		const onClose = vi.fn();

		const screen = await render(
			<ExerciseFormModal open onClose={onClose} exercise={undefined} />,
		);

		await fillRequired(screen);
		await userEvent.click(screen.getByRole("button", { name: "Create" }));

		await vi.waitFor(() => {
			expect(mockCreateExercise).toHaveBeenCalledWith({
				name: "Bench Press",
				equipmentId: null,
				categoryId: "category-1",
				level: "beginner",
				force: null,
				mechanic: null,
				loadType: "external",
				primaryMuscleIds: ["muscle-1"],
				secondaryMuscleIds: [],
				instructions: [],
				imageUrls: [],
			});
		});
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it.each([
		{
			option: "Assisted",
			loadType: "assisted",
			hintText:
				"Log the assistance as the weight. Less is better. Volume counts your body weight minus the assistance.",
		},
		{
			option: "Bodyweight",
			loadType: "bodyweight",
			hintText:
				"Log only the weight you add, or 0 for none. Volume also counts your full body weight, so it suits exercises such as pull-ups and dips.",
		},
	])(
		"saves a load type changed to $loadType and explains what to log",
		async ({ option, loadType, hintText }) => {
			imageSeed = [];
			const screen = await render(
				<ExerciseFormModal open onClose={vi.fn()} exercise={benchPress} />,
			);
			const hint = screen.getByText(hintText);
			await expect.element(hint).not.toBeInTheDocument();

			await userEvent.click(
				screen.getByRole("button", { name: option, exact: true }),
			);
			await expect.element(hint).toBeVisible();
			await userEvent.click(
				screen.getByRole("button", { name: "Save Changes" }),
			);

			await vi.waitFor(() => {
				expect(mockUpdateExercise).toHaveBeenCalledWith(
					expect.objectContaining({ id: "exercise-1", loadType }),
				);
			});
		},
	);

	it("links an assisted exercise to a shared one, and clears the link", async () => {
		imageSeed = [];
		const assisted = createAdminExercise({
			id: "band",
			name: "Band Dip",
			loadType: "assisted",
			primaryMuscleIds: ["muscle-1"],
			storedUnassistedVersion: { id: "bench", name: "Bench Dip" },
		});
		const screen = await render(
			<ExerciseFormModal open onClose={vi.fn()} exercise={assisted} />,
		);
		const field = screen.getByRole("combobox", { name: "Unassisted version" });
		await expect.element(field).toHaveTextContent("Bench Dip");
		expect(lookups.useExerciseSearch).toHaveBeenLastCalledWith("", undefined, {
			enabled: false,
			unassistedVersionFor: "shared",
			excludeExerciseId: "band",
		});
		const save = () => userEvent.click(button(screen, "Save Changes"));

		await userEvent.click(button(screen, "Dip"));
		await expect.element(field).toHaveTextContent("Dip");
		await save();
		await vi.waitFor(() =>
			expect(mockUpdateExercise).toHaveBeenLastCalledWith({
				id: "band",
				unassistedVersionId: "dip",
			}),
		);

		// The first None button belongs to a select: this one is inside the field's list.
		await userEvent.click(button(screen, "None").last());
		await expect.element(field).toHaveTextContent("None");
		await save();
		await vi.waitFor(() =>
			expect(mockUpdateExercise).toHaveBeenLastCalledWith({
				id: "band",
				unassistedVersionId: null,
			}),
		);
	});

	it("offers no unassisted version unless the exercise is assisted", async () => {
		const screen = await render(
			<ExerciseFormModal open onClose={vi.fn()} exercise={benchPress} />,
		);

		await expect.element(nameField(screen)).toBeVisible();
		await expect
			.element(screen.getByRole("combobox", { name: "Unassisted version" }))
			.not.toBeInTheDocument();
	});

	it("marks the dialog dirty while an edit differs from the exercise", async () => {
		imageSeed = [];
		const screen = await render(
			<ExerciseFormModal open onClose={vi.fn()} exercise={benchPress} />,
		);
		const dialog = screen.getByRole("dialog");
		await expect.element(dialog).toHaveAttribute("data-dirty", "false");

		await nameField(screen).fill("Paused Bench Press");
		await expect.element(dialog).toHaveAttribute("data-dirty", "true");

		await nameField(screen).fill("Bench Press");
		await expect.element(dialog).toHaveAttribute("data-dirty", "false");
	});

	describe("saving an edit", () => {
		const illustrated = createAdminExercise({
			...benchPress,
			imageUrls: ["/first.jpg", "/second.jpg"],
		});
		const existing = (url: string) => ({ type: "existing" as const, url });
		const unchangedImages = () => illustrated.imageUrls.map(existing);

		async function renderEdit() {
			const onClose = vi.fn();
			const screen = await render(
				<ExerciseFormModal open onClose={onClose} exercise={illustrated} />,
			);
			const save = () => button(screen, "Save Changes").click();
			return { screen, onClose, save };
		}

		it("sends a new name alone, leaving the images as they are", async () => {
			imageSeed = unchangedImages();
			const { screen, onClose, save } = await renderEdit();

			await nameField(screen).fill("Paused Bench Press");
			await save();

			await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
			expect(mockUpdateExercise).toHaveBeenCalledWith({
				id: "exercise-1",
				name: "Paused Bench Press",
			});
		});

		it.each([
			["removed", ["/second.jpg"]],
			["reordered", ["/second.jpg", "/first.jpg"]],
		])("sends the images alone once one is %s", async (_, urls) => {
			imageSeed = urls.map(existing);
			const { onClose, save } = await renderEdit();

			await save();

			await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
			expect(mockUpdateExercise).toHaveBeenCalledWith({
				id: "exercise-1",
				imageUrls: urls,
			});
		});

		it("closes without a request when nothing changed", async () => {
			imageSeed = unchangedImages();
			const { onClose, save } = await renderEdit();

			await save();

			await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
			expect(mockUpdateExercise).not.toHaveBeenCalled();
		});

		it("does not count a muscle turned off and on again as a change", async () => {
			imageSeed = unchangedImages();
			const { screen, onClose, save } = await renderEdit();
			const dialog = screen.getByRole("dialog");
			// The primary list comes first in the page.
			const pectorals = () => button(screen, "Pectorals").first();
			const delts = () => button(screen, "Delts").first();

			// Delts joins the primary muscles, then Pectorals moves behind it.
			await delts().click();
			await pectorals().click();
			await pectorals().click();
			// Delts goes back to being secondary.
			await button(screen, "Delts").last().click();

			await expect.element(dialog).toHaveAttribute("data-dirty", "false");
			await save();
			await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
			expect(mockUpdateExercise).not.toHaveBeenCalled();
		});
	});

	it.each([
		{
			change: "reopening the modal",
			closeFirst: true,
			next: benchPress,
		},
		{
			change: "switching to another exercise",
			closeFirst: false,
			next: createAdminExercise({
				id: "exercise-2",
				name: "Incline Press",
				instructions: ["Set the bench"],
			}),
		},
	])(
		"resets the draft and clears the error on $change",
		async ({ closeFirst, next }) => {
			imageSeed = [];
			const modal = (exercise: typeof next, open = true) => (
				<ExerciseFormModal open={open} onClose={vi.fn()} exercise={exercise} />
			);
			const screen = await render(modal(benchPress));
			await steps(screen).first().fill("Changed step");
			await nameField(screen).fill("");
			await button(screen, "Save Changes").click();
			const error = screen.getByText("Exercise name is required");
			await expect.element(error).toBeVisible();

			if (closeFirst) await screen.rerender(modal(benchPress, false));
			await screen.rerender(modal(next));

			await expect.element(nameField(screen)).toHaveValue(next.name);
			await expect
				.element(steps(screen).first())
				.toHaveValue(next.instructions[0]);
			await expect.element(error).not.toBeInTheDocument();
			await expect
				.element(screen.getByRole("dialog"))
				.toHaveAttribute("data-dirty", "false");
		},
	);

	it("offers retired lookups only where the exercise uses them", async () => {
		adminDataSeed = {
			equipment: [
				{ id: "equipment-1", name: "Barbell", retired: true },
				{ id: "equipment-2", name: "Sled", retired: true },
			],
			categories: [
				{ id: "category-1", name: "Chest", retired: true },
				{ id: "category-2", name: "Cardio", retired: true },
			],
			muscleGroups: [
				{ id: "muscle-1", name: "Pectorals", retired: true },
				{ id: "muscle-2", name: "Delts" },
				{ id: "muscle-3", name: "Neck", retired: true },
			],
		};

		const screen = await render(
			<ExerciseFormModal open onClose={vi.fn()} exercise={benchPress} />,
		);

		await expect.element(button(screen, "Barbell")).toBeInTheDocument();
		await expect.element(button(screen, "Chest")).toBeInTheDocument();
		await expect
			.element(button(screen, "Pectorals").first())
			.toBeInTheDocument();
		for (const unused of ["Sled", "Cardio", "Neck"]) {
			await expect.element(button(screen, unused)).not.toBeInTheDocument();
		}
	});
});
