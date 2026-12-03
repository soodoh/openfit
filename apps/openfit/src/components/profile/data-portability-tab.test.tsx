import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { queryKeys } from "@/lib/query-keys";
import { DataPortabilityTab } from "./data-portability-tab";

const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock("@/components/ui/dialog", () => ({
	DialogFooter: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
}));

vi.mock("@/lib/toast", () => ({
	toast: {
		success: (...args: unknown[]) => mockToastSuccess(...args),
		error: (...args: unknown[]) => mockToastError(...args),
	},
}));

const originalFetch = globalThis.fetch;

function renderWithQueryClient(ui: ReactNode, queryClient: QueryClient) {
	return render(
		<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
	);
}

describe("DataPortabilityTab", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(globalThis.fetch).toBe(originalFetch);
	});

	it("exports JSON and CSV downloads with Content-Disposition filenames", async () => {
		const createObjectUrlSpy = vi
			.spyOn(URL, "createObjectURL")
			.mockReturnValue("blob:mock-download");
		const revokeObjectUrlSpy = vi
			.spyOn(URL, "revokeObjectURL")
			.mockImplementation(() => undefined);
		const clickSpy = vi
			.spyOn(HTMLAnchorElement.prototype, "click")
			.mockImplementation(() => undefined);

		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ version: 1 }), {
					status: 200,
					headers: {
						"Content-Type": "application/json",
						"Content-Disposition":
							'attachment; filename="openfit-export-2026-04-01.json"',
					},
				}),
			)
			.mockResolvedValueOnce(
				new Response("Date,Exercise\n2026-04-01,Bench Press", {
					status: 200,
					headers: {
						"Content-Type": "text/csv",
					},
				}),
			);
		vi.stubGlobal("fetch", fetchMock);

		const onClose = vi.fn();
		const queryClient = new QueryClient();
		const screen = await renderWithQueryClient(
			<DataPortabilityTab onClose={onClose} />,
			queryClient,
		);

		await userEvent.click(screen.getByRole("button", { name: "Export JSON" }));
		expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/export?format=json");
		expect(mockToastSuccess).toHaveBeenCalledWith("Exported JSON data");

		await userEvent.click(screen.getByRole("button", { name: "Export CSV" }));
		expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/export?format=csv");
		expect(mockToastSuccess).toHaveBeenCalledWith("Exported CSV data");

		expect(createObjectUrlSpy).toHaveBeenCalledTimes(2);
		expect(revokeObjectUrlSpy).toHaveBeenCalledTimes(2);
		expect(clickSpy).toHaveBeenCalledTimes(2);

		await userEvent.click(screen.getByRole("button", { name: "Close" }));
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("shows an error banner and toast when export fails", async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(
				Response.json({ error: "Export unavailable" }, { status: 500 }),
			);
		vi.stubGlobal("fetch", fetchMock);

		const queryClient = new QueryClient();
		const screen = await renderWithQueryClient(
			<DataPortabilityTab onClose={vi.fn()} />,
			queryClient,
		);

		await userEvent.click(screen.getByRole("button", { name: "Export JSON" }));

		await expect
			.element(screen.getByText("Export unavailable"))
			.toBeInTheDocument();
		expect(mockToastError).toHaveBeenCalledWith("Export unavailable");
	});

	it("imports JSON and CSV files, invalidates relevant queries, and displays summary", async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(
				Response.json({
					importedSessions: 2,
					importedRoutines: 1,
					createdExercises: 1,
				}),
			)
			.mockResolvedValueOnce(
				Response.json({
					importedSessions: 1,
					importedRoutines: 0,
					createdExercises: 0,
				}),
			);
		vi.stubGlobal("fetch", fetchMock);

		const queryClient = new QueryClient();
		const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
		const screen = await renderWithQueryClient(
			<DataPortabilityTab onClose={vi.fn()} />,
			queryClient,
		);

		const fileInput = screen.getByLabelText("Import Backup / CSV");
		const jsonFile = new File(['{"version":1}'], "backup.json", {
			type: "application/json",
		});
		await userEvent.upload(fileInput, jsonFile);

		await expect
			.element(
				screen.getByText(
					"Imported 2 sessions, 1 routine, 1 custom exercise created.",
				),
			)
			.toBeInTheDocument();

		expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/import", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ format: "json", content: '{"version":1}' }),
		});
		expect(invalidateSpy).toHaveBeenCalledWith({
			queryKey: queryKeys.sessions.all,
		});
		expect(invalidateSpy).toHaveBeenCalledWith({
			queryKey: queryKeys.routines.all,
		});
		expect(invalidateSpy).toHaveBeenCalledWith({
			queryKey: queryKeys.exercises.all,
		});
		expect(invalidateSpy).toHaveBeenCalledWith({
			queryKey: queryKeys.dashboard.all,
		});
		expect(mockToastSuccess).toHaveBeenCalledWith({
			title: "Import complete",
			description: "Imported 2 sessions, 1 routine, 1 custom exercise created.",
		});

		// Upload a CSV file
		const csvFile = new File(["Exercise,Reps\nBench Press,10"], "strong.csv", {
			type: "text/csv",
		});
		await userEvent.upload(fileInput, csvFile);

		await expect
			.element(screen.getByText("Imported 1 session."))
			.toBeInTheDocument();
		expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/import", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				format: "csv",
				content: "Exercise,Reps\nBench Press,10",
			}),
		});
	});

	it("shows error feedback when import fails", async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(
				Response.json(
					{ error: "Invalid OpenFit export format" },
					{ status: 400 },
				),
			);
		vi.stubGlobal("fetch", fetchMock);

		const queryClient = new QueryClient();
		const screen = await renderWithQueryClient(
			<DataPortabilityTab onClose={vi.fn()} />,
			queryClient,
		);

		const fileInput = screen.getByLabelText("Import Backup / CSV");
		const badFile = new File(["{}"], "data.txt", { type: "text/plain" });
		await userEvent.upload(fileInput, badFile);

		await expect
			.element(screen.getByText("Invalid OpenFit export format"))
			.toBeInTheDocument();
		expect(mockToastError).toHaveBeenCalledWith(
			"Invalid OpenFit export format",
		);
	});
});
