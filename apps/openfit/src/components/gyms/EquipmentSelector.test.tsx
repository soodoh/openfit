import {
	focusManager,
	onlineManager,
	QueryClientProvider,
} from "@tanstack/react-query";
import type { ReactNode, RefObject } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { useEquipment } from "@/hooks/queries/use-lookups";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
	stubFetch,
} from "@/test/fetch";
import { createTestQueryClient } from "@/test/query-client";
import { queryResult } from "@/test/query-result";
import { regainWindowFocus } from "@/test/window-focus";
import { EquipmentSelector } from "./EquipmentSelector";

const mockUseEquipment = vi.fn<typeof useEquipment>();

vi.mock("@/components/ui/Button", () => ({
	Button: ({
		children,
		onClick,
		type,
		...props
	}: {
		children: ReactNode;
		onClick?: () => void;
		type?: "button" | "submit";
		[key: string]: unknown;
	}) => (
		<button type={type ?? "button"} onClick={onClick} {...props}>
			{children}
		</button>
	),
}));

vi.mock("./AutocompleteEquipment", () => ({
	AutocompleteEquipment: ({
		onSelect,
		searchRef,
	}: {
		onSelect: (equipmentId: string) => void;
		searchRef: RefObject<HTMLInputElement | null>;
	}) => (
		<>
			<input ref={searchRef} aria-label="Search equipment" />
			<button type="button" onClick={() => onSelect("equipment-4")}>
				Add equipment
			</button>
		</>
	),
}));

vi.mock("@/hooks", () => ({
	useEquipment: () => mockUseEquipment(),
}));

describe("EquipmentSelector", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockUseEquipment.mockReturnValue(
			queryResult.loaded([
				{ id: "equipment-3", name: "Kettlebell" },
				{ id: "equipment-1", name: "Barbell" },
				{ id: "equipment-2", name: "Cable Machine" },
			]),
		);
	});

	it("shows loading state while equipment is still being fetched", async () => {
		mockUseEquipment.mockReturnValueOnce(queryResult.loading());

		const screen = await render(
			<EquipmentSelector selectedIds={[]} onSelectionChange={vi.fn()} />,
		);

		await expect.element(screen.getByText("Loading equipment…")).toBeVisible();
		await expect
			.element(screen.getByText("No equipment is available."))
			.not.toBeInTheDocument();
	});

	it("sorts selected equipment and removes items", async () => {
		const onSelectionChange = vi.fn();

		const screen = await render(
			<EquipmentSelector
				selectedIds={["equipment-3", "equipment-1"]}
				onSelectionChange={onSelectionChange}
			/>,
		);

		await expect.element(screen.getByText("Barbell")).toBeInTheDocument();
		await expect.element(screen.getByText("Kettlebell")).toBeInTheDocument();
		await expect
			.element(screen.getByText("2 equipment selected").nth(0))
			.toBeInTheDocument();

		await userEvent.click(
			screen.getByRole("button", { name: "Remove Barbell" }),
		);

		expect(onSelectionChange).toHaveBeenCalledWith(["equipment-3"]);

		await userEvent.click(
			screen.getByRole("button", { name: "Add equipment" }),
		);

		expect(onSelectionChange).toHaveBeenLastCalledWith([
			"equipment-3",
			"equipment-1",
			"equipment-4",
		]);
	});
});

describe("EquipmentSelector requesting equipment", () => {
	const failure = async () =>
		createJsonErrorResponse("Failed", { status: 500 });
	const success = async () =>
		createJsonSuccessResponse([{ id: "equipment-1", name: "Barbell" }]);
	let respond: () => Promise<Response>;

	beforeEach(() => {
		respond = failure;
		vi.stubGlobal(
			"fetch",
			vi.fn(() => respond()),
		);
		mockUseEquipment.mockImplementation(useEquipment);
	});

	afterEach(() => {
		focusManager.setFocused(undefined);
		onlineManager.setOnline(true);
		vi.unstubAllGlobals();
	});

	it("shows a first load paused offline as loading", async () => {
		const api = stubFetch({ "/api/lookups/equipment": success });
		onlineManager.setOnline(false);
		const screen = await render(
			<QueryClientProvider client={createTestQueryClient()}>
				<EquipmentSelector selectedIds={[]} onSelectionChange={vi.fn()} />
			</QueryClientProvider>,
		);
		const loading = screen.getByText("Loading equipment…");

		await expect.element(loading).toBeVisible();
		expect(api.calls()).toEqual([]);

		onlineManager.setOnline(true);
		await expect
			.element(screen.getByRole("textbox", { name: "Search equipment" }))
			.toBeVisible();
		await expect.element(loading).not.toBeInTheDocument();
	});

	it("keeps the focused retry while equipment is refetched on window focus, then moves to search", async () => {
		const screen = await render(
			<QueryClientProvider client={createTestQueryClient()}>
				<EquipmentSelector selectedIds={[]} onSelectionChange={vi.fn()} />
			</QueryClientProvider>,
		);
		const error = screen.getByText("Could not load equipment.");
		const retry = screen.getByRole("button", {
			name: "Retry loading equipment",
		});
		await expect.element(error).toBeVisible();
		(retry.element() as HTMLElement).focus();

		const failed = Promise.withResolvers<Response>();
		respond = () => failed.promise;
		regainWindowFocus();

		await expect.element(retry).toHaveAttribute("aria-disabled", "true");
		await expect.element(error).toBeVisible();
		await expect.element(retry).toHaveFocus();
		await expect
			.element(screen.getByText("Loading equipment…"))
			.not.toBeInTheDocument();
		failed.resolve(await failure());
		await expect.element(retry).toHaveAttribute("aria-disabled", "false");
		await expect.element(error).toBeVisible();
		await expect.element(retry).toHaveFocus();

		respond = success;
		regainWindowFocus();

		await expect
			.element(screen.getByRole("textbox", { name: "Search equipment" }))
			.toHaveFocus();
		await expect.element(error).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();
	});

	it("still names retired equipment that the gym has", async () => {
		mockUseEquipment.mockReturnValue(
			queryResult.loaded([{ id: "rope", name: "Rope", retired: true }]),
		);

		const screen = await render(
			<EquipmentSelector selectedIds={["rope"]} onSelectionChange={vi.fn()} />,
		);

		await expect
			.element(screen.getByRole("button", { name: "Remove Rope" }))
			.toBeVisible();
	});
});
