import "@/styles/globals.css";
import {
	focusManager,
	onlineManager,
	QueryClientProvider,
} from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import {
	createJsonErrorResponse,
	createJsonSuccessResponse,
	stubFetch,
} from "@/test/fetch";
import { createTestQueryClient } from "@/test/query-client";
import { regainWindowFocus } from "@/test/window-focus";
import { LookupTable } from "./LookupTable";

const failure = () => createJsonErrorResponse("Failed", { status: 500 });
const rows = (name: string) =>
	createJsonSuccessResponse({
		items: [{ id: name, name }],
		total: 1,
		page: 1,
		pageSize: 10,
	});

describe("Admin collection requesting its rows", () => {
	let respond: (search: string | null) => Response | Promise<Response>;

	beforeEach(async () => {
		await page.viewport(1280, 800);
		vi.stubGlobal(
			"fetch",
			vi.fn(async (input: RequestInfo | URL) =>
				respond(
					new URL(String(input), location.origin).searchParams.get("search"),
				),
			),
		);
	});

	afterEach(() => {
		focusManager.setFocused(undefined);
		onlineManager.setOnline(true);
		vi.unstubAllGlobals();
	});

	async function renderEquipment(client = createTestQueryClient()) {
		const screen = await render(
			<QueryClientProvider client={client}>
				<LookupTable
					title="Equipment"
					singularTitle="Equipment"
					description="Shared equipment."
					lookupType="equipment"
				/>
			</QueryClientProvider>,
		);
		return {
			screen,
			search: screen.getByRole("searchbox", { name: "Search equipment" }),
			error: screen.getByText(
				"Couldn’t load equipment. Your search is unchanged.",
			),
			retry: screen.getByRole("button", { name: "Retry" }),
			loading: screen.getByText("Loading equipment…"),
			table: screen.getByRole("table", { name: "Equipment" }),
		};
	}

	it("shows a first load paused offline as loading", async () => {
		const api = stubFetch({ "/api/admin/lookups": () => rows("Barbell") });
		onlineManager.setOnline(false);
		const { screen, loading, table } = await renderEquipment();

		await expect.element(loading).toBeVisible();
		await expect
			.element(screen.getByText("No equipment yet."))
			.not.toBeInTheDocument();
		expect(api.calls()).toEqual([]);

		onlineManager.setOnline(true);
		await expect.element(table.getByText("Barbell")).toBeVisible();
		await expect.element(loading).not.toBeInTheDocument();
	});

	it("keeps the focused retry while refetched on window focus, then moves focus to search", async () => {
		respond = failure;
		const { search, error, retry, loading, table } = await renderEquipment();
		await expect.element(error).toBeVisible();
		(retry.element() as HTMLElement).focus();

		const pending = Promise.withResolvers<Response>();
		respond = () => pending.promise;
		regainWindowFocus();

		await expect.element(retry).toHaveAttribute("aria-disabled", "true");
		await expect.element(error).toBeVisible();
		await expect.element(retry).toHaveFocus();
		await expect.element(loading).not.toBeInTheDocument();
		pending.resolve(failure());
		await expect.element(retry).toHaveAttribute("aria-disabled", "false");
		await expect.element(retry).toHaveFocus();

		respond = () => rows("Barbell");
		regainWindowFocus();

		await expect.element(table).toBeVisible();
		await expect.element(search).toHaveFocus();
		await expect.element(error).not.toBeInTheDocument();
		await expect.element(retry).not.toBeInTheDocument();
	});

	it("keeps the focused retry through the automatic retries of a refetch", async () => {
		respond = failure;
		const { error, retry, loading } = await renderEquipment(
			createTestQueryClient({
				defaultOptions: { queries: { retry: 1, retryDelay: 0 } },
			}),
		);
		await expect.element(error).toBeVisible();
		(retry.element() as HTMLElement).focus();

		const automatic = Promise.withResolvers<Response>();
		const attempt = vi
			.fn<() => Response | Promise<Response>>()
			.mockImplementationOnce(failure)
			.mockImplementation(() => automatic.promise);
		respond = attempt;
		regainWindowFocus();

		await vi.waitFor(() => expect(attempt).toHaveBeenCalledTimes(2));
		await expect.element(retry).toHaveAttribute("aria-disabled", "true");
		await expect.element(error).toBeVisible();
		await expect.element(retry).toHaveFocus();
		await expect.element(loading).not.toBeInTheDocument();
		automatic.resolve(failure());
		await expect.element(retry).toHaveAttribute("aria-disabled", "false");
		await expect.element(retry).toHaveFocus();
	});

	it("keeps a failed search's error while earlier rows stand in during its refetch", async () => {
		respond = (term) => (term ? failure() : rows("Barbell"));
		const { screen, search, error, retry, table } = await renderEquipment();
		await expect.element(table).toBeVisible();
		await userEvent.fill(search, "rope");
		await expect.element(error).toBeVisible();
		(retry.element() as HTMLElement).focus();

		const pending = Promise.withResolvers<Response>();
		respond = () => pending.promise;
		regainWindowFocus();

		await expect.element(retry).toHaveAttribute("aria-disabled", "true");
		await expect.element(error).toBeVisible();
		await expect.element(retry).toHaveFocus();
		await expect.element(table).not.toBeInTheDocument();
		await expect
			.element(screen.getByRole("navigation", { name: "Equipment pages" }))
			.not.toBeInTheDocument();

		pending.resolve(rows("Jump Rope"));

		await expect.element(table.getByText("Jump Rope")).toBeVisible();
		await expect.element(search).toHaveFocus();
		await expect.element(error).not.toBeInTheDocument();
	});

	it("keeps a pressed retry focused until it succeeds", async () => {
		respond = failure;
		const { search, error, retry, table } = await renderEquipment();
		await expect.element(error).toBeVisible();

		const pending = Promise.withResolvers<Response>();
		respond = () => pending.promise;
		await userEvent.click(retry);

		await expect.element(retry).toHaveAttribute("aria-disabled", "true");
		await expect.element(error).toBeVisible();
		await expect.element(retry).toHaveFocus();
		pending.resolve(rows("Barbell"));

		await expect.element(table).toBeVisible();
		await expect.element(search).toHaveFocus();
	});

	it("drops a pressed retry when the search changes", async () => {
		respond = failure;
		const { search, error, retry, loading } = await renderEquipment();
		await expect.element(error).toBeVisible();

		respond = () => new Promise<Response>(() => {});
		await userEvent.click(retry);
		await expect.element(retry).toHaveAttribute("aria-disabled", "true");
		await userEvent.fill(search, "rope");

		await expect.element(loading).toBeVisible();
		await expect.element(error).not.toBeInTheDocument();
		await expect.element(search).toHaveFocus();
	});
});
