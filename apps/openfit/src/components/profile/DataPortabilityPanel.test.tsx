import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { queryKeys } from "@/lib/query-keys";
import { DataPortabilityPanel } from "./DataPortabilityPanel";

const originalFetch = globalThis.fetch;

async function renderPanel(queryClient = new QueryClient()) {
	const screen = await render(
		<QueryClientProvider client={queryClient}>
			<DataPortabilityPanel />
		</QueryClientProvider>,
	);
	const exportRegion = screen.getByRole("region", { name: "Export data" });
	const importRegion = screen.getByRole("region", { name: "Import data" });
	return { screen, exportRegion, importRegion };
}

function stubDownloads() {
	vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-download");
	vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
	return vi
		.spyOn(HTMLAnchorElement.prototype, "click")
		.mockImplementation(() => undefined);
}

function fileInput() {
	return page.getByLabelText("Import file");
}

describe("DataPortabilityPanel", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		expect(globalThis.fetch).toBe(originalFetch);
	});

	it("describes each export and what an import does before a file is chosen", async () => {
		const { exportRegion, importRegion } = await renderPanel();
		await expect
			.element(exportRegion.getByRole("button", { name: "Export JSON" }))
			.toHaveAccessibleDescription(
				"Workouts, routines, custom exercises and gym configurations, as an OpenFit JSON file.",
			);
		await expect
			.element(exportRegion.getByRole("button", { name: "Export CSV" }))
			.toHaveAccessibleDescription(
				"Workout history as a CSV file for spreadsheets.",
			);
		await expect
			.element(
				importRegion.getByText(
					"Choose an OpenFit JSON file, or a workout CSV exported from OpenFit, Strong or Hevy.",
				),
			)
			.toBeVisible();
		const choose = importRegion.getByRole("button", { name: "Choose file" });
		await expect
			.element(choose)
			.toHaveAccessibleDescription(
				/Files can be up to 50 MB\..*Imports add records\. Nothing you already have is replaced\..*Unmatched exercises become custom exercises\..*Gyms in a JSON export aren’t restored.*Profile settings in a JSON export, including body weight, aren’t restored\. Enter them again under Settings\./,
			);
	});

	it("shows export progress and the downloaded file next to Export", async () => {
		const click = stubDownloads();
		const json = Promise.withResolvers<Response>();
		const fetchMock = vi
			.fn()
			.mockReturnValueOnce(json.promise)
			.mockResolvedValueOnce(
				new Response("Date,Exercise\n2026-04-01,Bench Press", {
					status: 200,
					headers: { "Content-Type": "text/csv" },
				}),
			);
		vi.stubGlobal("fetch", fetchMock);
		const { exportRegion, importRegion } = await renderPanel();

		const exportJson = exportRegion.getByRole("button", {
			name: "Export JSON",
		});
		await userEvent.click(exportJson);
		await expect
			.element(exportRegion.getByRole("status"))
			.toHaveTextContent("Exporting JSON…");
		await expect.element(exportJson).toHaveFocus();
		await expect
			.element(exportRegion.getByRole("button", { name: "Export CSV" }))
			.toHaveAttribute("aria-disabled", "true");
		expect(fetchMock).toHaveBeenCalledTimes(1);
		json.resolve(
			new Response(JSON.stringify({ version: 1 }), {
				status: 200,
				headers: {
					"Content-Disposition":
						'attachment; filename="openfit-export-2026-04-01.json"',
				},
			}),
		);
		await expect
			.element(exportRegion.getByRole("status"))
			.toHaveTextContent(
				"JSON export downloaded as openfit-export-2026-04-01.json.",
			);
		expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/export?format=json");

		await userEvent.click(
			exportRegion.getByRole("button", { name: "Export CSV" }),
		);
		await expect
			.element(exportRegion.getByRole("status"))
			.toHaveTextContent("CSV export downloaded as openfit-export.csv.");
		expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/export?format=csv");
		expect(click).toHaveBeenCalledTimes(2);
		await expect
			.element(importRegion.getByRole("status"))
			.toHaveTextContent("");
	});

	it("keeps an export failure inline with a retry", async () => {
		stubDownloads();
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(
				Response.json({ error: "Export unavailable" }, { status: 500 }),
			)
			.mockResolvedValueOnce(new Response("{}", { status: 200 }));
		vi.stubGlobal("fetch", fetchMock);
		const { exportRegion } = await renderPanel();

		await userEvent.click(
			exportRegion.getByRole("button", { name: "Export JSON" }),
		);
		await expect
			.element(exportRegion.getByRole("status"))
			.toHaveTextContent("Couldn't export JSON: Export unavailable");
		const retry = exportRegion.getByRole("button", {
			name: "Retry JSON export",
		});
		await userEvent.click(retry);
		await expect
			.element(exportRegion.getByRole("status"))
			.toHaveTextContent("JSON export downloaded as openfit-export.json.");
		expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/export?format=json");
		await expect
			.element(exportRegion.getByRole("button", { name: "Export JSON" }))
			.toHaveFocus();
	});

	it("imports JSON and CSV files, refreshes workout data and shows the counts inline", async () => {
		const pending = Promise.withResolvers<Response>();
		const fetchMock = vi
			.fn()
			.mockReturnValueOnce(pending.promise)
			.mockResolvedValueOnce(
				Response.json({
					importedSessions: 1,
					importedRoutines: 0,
					createdExercises: 0,
				}),
			);
		vi.stubGlobal("fetch", fetchMock);
		const queryClient = new QueryClient();
		const invalidate = vi.spyOn(queryClient, "invalidateQueries");
		const { importRegion } = await renderPanel(queryClient);

		await userEvent.upload(
			fileInput(),
			new File(['{"version":1}'], "backup.json", { type: "application/json" }),
		);
		await expect
			.element(importRegion.getByRole("status"))
			.toHaveTextContent("Importing backup.json…");
		pending.resolve(
			Response.json({
				importedSessions: 2,
				importedRoutines: 1,
				createdExercises: 1,
			}),
		);
		await expect
			.element(importRegion.getByRole("status"))
			.toHaveTextContent(
				"backup.json: Imported 2 sessions, 1 routine, 1 custom exercise created.",
			);
		expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/import", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ format: "json", content: '{"version":1}' }),
		});
		for (const queryKey of [
			queryKeys.sessions.all,
			queryKeys.routines.all,
			queryKeys.routineDays.all,
			queryKeys.exercises.all,
			queryKeys.dashboard.all,
		]) {
			expect(invalidate).toHaveBeenCalledWith({ queryKey });
		}

		await userEvent.upload(
			fileInput(),
			new File(["Exercise,Reps\nBench Press,10"], "strong.csv", {
				type: "text/csv",
			}),
		);
		await expect
			.element(importRegion.getByRole("status"))
			.toHaveTextContent("strong.csv: Imported 1 session.");
		expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/import", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				format: "csv",
				content: "Exercise,Reps\nBench Press,10",
			}),
		});
	});

	it("keeps an import failure inline, leaves Choose file available and retries the same file", async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(
				Response.json(
					{ error: "Invalid OpenFit export format" },
					{ status: 400 },
				),
			)
			.mockResolvedValueOnce(
				Response.json({
					importedSessions: 3,
					importedRoutines: 0,
					createdExercises: 2,
				}),
			);
		vi.stubGlobal("fetch", fetchMock);
		const { importRegion } = await renderPanel();

		await userEvent.upload(
			fileInput(),
			new File(["{}"], "data.txt", { type: "text/plain" }),
		);
		await expect
			.element(importRegion.getByRole("status"))
			.toHaveTextContent(
				"Couldn't import data.txt: Invalid OpenFit export format",
			);
		await expect
			.element(importRegion.getByRole("button", { name: "Choose file" }))
			.not.toHaveAttribute("aria-disabled");
		await userEvent.click(
			importRegion.getByRole("button", { name: "Retry importing data.txt" }),
		);
		await expect
			.element(importRegion.getByRole("status"))
			.toHaveTextContent(
				"data.txt: Imported 3 sessions, 2 custom exercises created.",
			);
		expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/import", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ format: "json", content: "{}" }),
		});
		await expect
			.element(importRegion.getByRole("button", { name: "Choose file" }))
			.toHaveFocus();
	});

	it("rejects a file over the import limit without sending it", async () => {
		const fetchMock = vi.fn();
		vi.stubGlobal("fetch", fetchMock);
		const { importRegion } = await renderPanel();

		// `userEvent.upload` refuses a file this large, so put it on the input here.
		const files = new DataTransfer();
		files.items.add(
			new File([new Uint8Array(50 * 1024 * 1024 + 1)], "huge.json"),
		);
		const input = fileInput().element() as HTMLInputElement;
		input.files = files.files;
		input.dispatchEvent(new Event("change", { bubbles: true }));

		await expect
			.element(importRegion.getByRole("status"))
			.toHaveTextContent(
				"Couldn't import huge.json: Import content exceeds maximum allowed size of 50MB",
			);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it.each(["empty.json", "empty.csv"])(
		"says why %s can't be imported without sending it",
		async (name) => {
			const fetchMock = vi.fn();
			vi.stubGlobal("fetch", fetchMock);
			const { importRegion } = await renderPanel();

			await userEvent.upload(fileInput(), new File([], name));

			await expect
				.element(importRegion.getByRole("status"))
				.toHaveTextContent(
					`Couldn't import ${name}: Import content is required`,
				);
			expect(fetchMock).not.toHaveBeenCalled();
		},
	);

	it("opens the file picker from Choose file", async () => {
		const { importRegion } = await renderPanel();
		const picker = vi.fn((event: Event) => event.preventDefault());
		document
			.querySelector<HTMLInputElement>('input[type="file"]')
			?.addEventListener("click", picker);
		await userEvent.click(
			importRegion.getByRole("button", { name: "Choose file" }),
		);
		expect(picker).toHaveBeenCalledTimes(1);
	});
});
