import { useQueryClient } from "@tanstack/react-query";
import { FileJson, FileSpreadsheet, Upload } from "lucide-react";
import {
	type ChangeEvent,
	type ReactNode,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { Button } from "@/components/ui/Button";
import { DialogBody } from "@/components/ui/Dialog";
import { InlineFeedback } from "@/components/ui/InlineFeedback";
import type { ImportDataResult } from "@/lib/api-types";
import {
	IMPORT_EMPTY_MESSAGE,
	IMPORT_TOO_LARGE_MESSAGE,
	MAX_IMPORT_CONTENT_BYTES,
} from "@/lib/import-limit";
import { queryKeys } from "@/lib/query-keys";
import { fetchJson } from "@/lib/request-helpers";

type Format = "json" | "csv";
type Operation<Subject> =
	| { state: "pending"; subject: Subject; retry?: boolean }
	| { state: "done"; subject: Subject; message: string }
	| { state: "failed"; subject: Subject; message: string };

function extractDownloadFilename(
	contentDisposition: string | null,
	fallback: string,
): string {
	if (!contentDisposition) {
		return fallback;
	}
	const match = contentDisposition.match(/filename="?([^";]+)"?/i);
	return match?.[1] ?? fallback;
}

function detectImportFormat(fileName: string, content: string): Format {
	const lowerName = fileName.trim().toLowerCase();
	if (lowerName.endsWith(".json")) {
		return "json";
	}
	if (lowerName.endsWith(".csv")) {
		return "csv";
	}
	return content.trimStart().startsWith("{") ? "json" : "csv";
}

function formatImportSummary(result: ImportDataResult): string {
	const parts: string[] = [];
	parts.push(
		`${result.importedSessions} ${result.importedSessions === 1 ? "session" : "sessions"}`,
	);
	if (result.importedRoutines > 0) {
		parts.push(
			`${result.importedRoutines} ${result.importedRoutines === 1 ? "routine" : "routines"}`,
		);
	}
	if (result.createdExercises > 0) {
		parts.push(
			`${result.createdExercises} custom ${result.createdExercises === 1 ? "exercise" : "exercises"} created`,
		);
	}
	return `Imported ${parts.join(", ")}.`;
}

function errorMessage(caughtError: unknown, fallback: string): string {
	return caughtError instanceof Error && caughtError.message
		? caughtError.message
		: fallback;
}

const EXPORTS = [
	{
		format: "json",
		label: "Export JSON",
		icon: FileJson,
		description:
			"Workouts, routines, custom exercises and gym configurations, as an OpenFit JSON file.",
	},
	{
		format: "csv",
		label: "Export CSV",
		icon: FileSpreadsheet,
		description: "Workout history as a CSV file for spreadsheets.",
	},
] as const;

/**
 * Export and import, each with its own pending, result and recovery shown next to the action.
 * Status is announced in place; focus stays where the person left it.
 */
export function DataPortabilityPanel(): ReactNode {
	const queryClient = useQueryClient();
	const id = useId();
	const fileInputRef = useRef<HTMLInputElement>(null);
	const chooseRef = useRef<HTMLButtonElement>(null);
	const exportRefs = useRef(new Map<Format, HTMLButtonElement>());
	const [exporting, setExporting] = useState<Operation<Format>>();
	const [importing, setImporting] = useState<Operation<File>>();

	// A successful retry removes its button; continue from the operation's own action.
	useEffect(() => {
		if (exporting?.state !== "done" || document.activeElement !== document.body)
			return;
		exportRefs.current.get(exporting.subject)?.focus();
	}, [exporting]);
	useEffect(() => {
		if (importing?.state !== "done" || document.activeElement !== document.body)
			return;
		chooseRef.current?.focus();
	}, [importing]);

	const runExport = async (format: Format, retry = false) => {
		if (exporting?.state === "pending") return;
		const name = format.toUpperCase();
		setExporting({ state: "pending", subject: format, retry });
		try {
			const response = await fetch(`/api/export?format=${format}`);
			if (!response.ok) {
				let message = `Failed to export ${name}`;
				try {
					const body = (await response.json()) as { error?: string };
					if (body.error) {
						message = body.error;
					}
				} catch {
					// Use default message
				}
				throw new Error(message);
			}

			const blob = await response.blob();
			const filename = extractDownloadFilename(
				response.headers.get("Content-Disposition"),
				`openfit-export.${format}`,
			);
			const url = URL.createObjectURL(blob);
			const anchor = document.createElement("a");
			anchor.href = url;
			anchor.download = filename;
			document.body.appendChild(anchor);
			anchor.click();
			anchor.remove();
			URL.revokeObjectURL(url);
			setExporting({
				state: "done",
				subject: format,
				message: `${name} export downloaded as ${filename}.`,
			});
		} catch (caughtError) {
			setExporting({
				state: "failed",
				subject: format,
				message: `Couldn't export ${name}: ${errorMessage(caughtError, `Failed to export ${name}`)}`,
			});
		}
	};

	const runImport = async (file: File, retry = false) => {
		if (importing?.state === "pending") return;
		setImporting({ state: "pending", subject: file, retry });
		try {
			// The server can't name the limit for a body too large for it to read.
			if (file.size > MAX_IMPORT_CONTENT_BYTES) {
				throw new Error(IMPORT_TOO_LARGE_MESSAGE);
			}
			const content = await file.text();
			// The server's reply to empty content doesn't say why in `error`.
			if (!content) {
				throw new Error(IMPORT_EMPTY_MESSAGE);
			}
			const format = detectImportFormat(file.name, content);
			const response = await fetch("/api/import", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ format, content }),
			});
			const result = await fetchJson<ImportDataResult>(
				response,
				"Failed to import data",
			);

			await Promise.all([
				queryClient.invalidateQueries({ queryKey: queryKeys.sessions.all }),
				queryClient.invalidateQueries({ queryKey: queryKeys.routines.all }),
				queryClient.invalidateQueries({ queryKey: queryKeys.routineDays.all }),
				queryClient.invalidateQueries({ queryKey: queryKeys.exercises.all }),
				queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
			]);
			setImporting({
				state: "done",
				subject: file,
				message: `${file.name}: ${formatImportSummary(result)}`,
			});
		} catch (caughtError) {
			setImporting({
				state: "failed",
				subject: file,
				message: `Couldn't import ${file.name}: ${errorMessage(caughtError, "Failed to import data")}`,
			});
		}
	};

	const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (file) void runImport(file);
	};

	const exportPending = exporting?.state === "pending";
	const importPending = importing?.state === "pending";
	let exportMessage: string | undefined;
	if (exporting?.state === "pending")
		exportMessage = `Exporting ${exporting.subject.toUpperCase()}…`;
	else exportMessage = exporting?.message;
	let importMessage: string | undefined;
	if (importing?.state === "pending")
		importMessage = `Importing ${importing.subject.name}…`;
	else importMessage = importing?.message;

	return (
		<DialogBody className="px-6 py-5">
			<div className="grid gap-4 lg:grid-cols-2">
				<section
					aria-labelledby={`${id}-export`}
					className="space-y-4 rounded-control border bg-card p-4"
				>
					<div>
						<h3 id={`${id}-export`} className="text-base font-semibold">
							Export data
						</h3>
						<p className="text-sm text-muted-foreground">
							Download a copy of your OpenFit data.
						</p>
					</div>
					{EXPORTS.map(({ format, label, icon: Icon, description }) => (
						<div key={format} className="space-y-2">
							<p
								id={`${id}-${format}`}
								className="text-xs text-muted-foreground"
							>
								{description}
							</p>
							<Button
								type="button"
								variant="outline"
								className="w-full justify-start"
								aria-describedby={`${id}-${format}`}
								ref={(node) => {
									if (node) exportRefs.current.set(format, node);
								}}
								aria-disabled={exportPending || undefined}
								onClick={() => void runExport(format)}
							>
								<Icon aria-hidden="true" />
								{label}
							</Button>
						</div>
					))}
					<InlineFeedback
						message={exportMessage}
						error={exporting?.state === "failed"}
						action={
							(exporting?.state === "failed" ||
								(exporting?.state === "pending" && exporting.retry)) && (
								<Button
									type="button"
									variant="outline"
									size="sm"
									className="mt-2"
									aria-disabled={exportPending || undefined}
									onClick={() => void runExport(exporting.subject, true)}
								>
									Retry {exporting.subject.toUpperCase()} export
								</Button>
							)
						}
					/>
				</section>

				<section
					aria-labelledby={`${id}-import`}
					className="space-y-4 rounded-control border bg-card p-4"
				>
					<div>
						<h3 id={`${id}-import`} className="text-base font-semibold">
							Import data
						</h3>
						<p className="text-sm text-muted-foreground">
							Choose an OpenFit JSON file, or a workout CSV exported from
							OpenFit, Strong or Hevy.
						</p>
					</div>
					<ul
						id={`${id}-import-rules`}
						className="list-disc space-y-1 ps-5 text-xs text-muted-foreground"
					>
						<li>Files can be up to 50 MB.</li>
						<li>Imports add records. Nothing you already have is replaced.</li>
						<li>Unmatched exercises become custom exercises.</li>
						<li>
							Gyms in a JSON export aren’t restored. Add them again under
							Equipment.
						</li>
						<li>
							Profile settings in a JSON export, including body weight, aren’t
							restored. Enter them again under Settings.
						</li>
					</ul>
					<input
						ref={fileInputRef}
						type="file"
						accept=".json,.csv"
						aria-label="Import file"
						tabIndex={-1}
						hidden
						onChange={handleFileChange}
					/>
					<Button
						type="button"
						className="w-full"
						ref={chooseRef}
						aria-describedby={`${id}-import-rules`}
						aria-disabled={importPending || undefined}
						onClick={() => {
							if (!importPending) fileInputRef.current?.click();
						}}
					>
						<Upload aria-hidden="true" />
						Choose file
					</Button>
					<InlineFeedback
						message={importMessage}
						error={importing?.state === "failed"}
						action={
							(importing?.state === "failed" ||
								(importing?.state === "pending" && importing.retry)) && (
								<Button
									type="button"
									variant="outline"
									size="sm"
									className="mt-2"
									aria-disabled={importPending || undefined}
									onClick={() => void runImport(importing.subject, true)}
								>
									Retry importing {importing.subject.name}
								</Button>
							)
						}
					/>
				</section>
			</div>
		</DialogBody>
	);
}

export default DataPortabilityPanel;
