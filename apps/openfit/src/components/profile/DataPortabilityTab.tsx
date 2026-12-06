import { useQueryClient } from "@tanstack/react-query";
import {
	AlertCircle,
	CheckCircle2,
	Download,
	FileJson,
	FileSpreadsheet,
	Loader2,
	Upload,
} from "lucide-react";
import { type ChangeEvent, type ReactNode, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { DialogFooter } from "@/components/ui/Dialog";
import { Label } from "@/components/ui/Label";
import type { ImportDataResult } from "@/lib/api-types";
import { queryKeys } from "@/lib/query-keys";
import { fetchJson } from "@/lib/request-helpers";
import { toast } from "@/lib/toast";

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

function detectImportFormat(fileName: string, content: string): "json" | "csv" {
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

export function DataPortabilityTab({
	onClose,
}: {
	onClose: () => void;
}): ReactNode {
	const queryClient = useQueryClient();
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [exportingFormat, setExportingFormat] = useState<"json" | "csv" | null>(
		null,
	);
	const [isImporting, setIsImporting] = useState(false);
	const [importSummary, setImportSummary] = useState<string | undefined>(
		undefined,
	);
	const [error, setError] = useState<string | undefined>(undefined);

	const handleExport = async (format: "json" | "csv") => {
		setExportingFormat(format);
		setError(undefined);
		try {
			const response = await fetch(`/api/export?format=${format}`);
			if (!response.ok) {
				let message = `Failed to export ${format.toUpperCase()}`;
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

			toast.success(`Exported ${format.toUpperCase()} data`);
		} catch (caughtError) {
			const message =
				caughtError instanceof Error
					? caughtError.message
					: `Failed to export ${format.toUpperCase()}`;
			setError(message);
			toast.error(message);
		} finally {
			setExportingFormat(null);
		}
	};

	const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		if (!file) {
			return;
		}
		setIsImporting(true);
		setError(undefined);
		setImportSummary(undefined);

		try {
			const content = await file.text();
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

			const summary = formatImportSummary(result);
			setImportSummary(summary);
			toast.success({
				title: "Import complete",
				description: summary,
			});
		} catch (caughtError) {
			const message =
				caughtError instanceof Error
					? caughtError.message
					: "Failed to import data";
			setError(message);
			toast.error(message);
		} finally {
			setIsImporting(false);
			if (fileInputRef.current) {
				fileInputRef.current.value = "";
			}
		}
	};

	return (
		<div className="flex flex-col h-full">
			<div className="px-6 py-5 space-y-6 flex-1">
				<div className="space-y-3">
					<div>
						<h3 className="text-sm font-medium">Export Your Data</h3>
						<p className="text-xs text-muted-foreground mt-1">
							Download a full JSON backup (routines, custom exercises, gyms, and
							workouts) or a spreadsheet-friendly CSV of your workout history.
						</p>
					</div>
					<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
						<Button
							type="button"
							variant="outline"
							disabled={exportingFormat !== null}
							onClick={() => void handleExport("json")}
							className="justify-start gap-2 h-11"
						>
							{exportingFormat === "json" ? (
								<Loader2 className="h-4 w-4 animate-spin" />
							) : (
								<FileJson className="h-4 w-4 text-primary" />
							)}
							<span>Export JSON</span>
							<Download className="h-3.5 w-3.5 ml-auto text-muted-foreground" />
						</Button>
						<Button
							type="button"
							variant="outline"
							disabled={exportingFormat !== null}
							onClick={() => void handleExport("csv")}
							className="justify-start gap-2 h-11"
						>
							{exportingFormat === "csv" ? (
								<Loader2 className="h-4 w-4 animate-spin" />
							) : (
								<FileSpreadsheet className="h-4 w-4 text-primary" />
							)}
							<span>Export CSV</span>
							<Download className="h-3.5 w-3.5 ml-auto text-muted-foreground" />
						</Button>
					</div>
				</div>

				<div className="space-y-3 pt-2 border-t border-border/50">
					<div>
						<Label
							htmlFor="import-data-file"
							className="text-sm font-medium block"
						>
							Import Backup / CSV
						</Label>
						<p className="text-xs text-muted-foreground mt-1">
							Import an OpenFit JSON backup or a workout CSV export (OpenFit,
							Strong, or Hevy format). Unmatched exercises are added as custom
							exercises.
						</p>
					</div>

					<div className="flex items-center gap-3">
						<input
							ref={fileInputRef}
							id="import-data-file"
							type="file"
							accept=".json,.csv"
							disabled={isImporting}
							onChange={(event) => void handleFileChange(event)}
							className="block w-full text-sm text-muted-foreground file:mr-3 file:py-2 file:px-3 file:rounded-md file:border file:border-border file:text-xs file:font-medium file:bg-muted file:text-foreground hover:file:bg-muted/80 cursor-pointer disabled:opacity-50"
						/>
						{isImporting && (
							<Loader2
								aria-label="Importing data"
								className="h-4 w-4 animate-spin text-muted-foreground shrink-0"
							/>
						)}
					</div>

					{isImporting && (
						<p className="text-xs text-muted-foreground flex items-center gap-1.5">
							<Upload className="h-3.5 w-3.5" />
							Importing your workout data...
						</p>
					)}

					{importSummary && (
						<div
							role="status"
							className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-sm text-emerald-700 dark:text-emerald-300 flex items-start gap-2"
						>
							<CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
							<span>{importSummary}</span>
						</div>
					)}

					{error && (
						<p
							role="alert"
							className="text-sm text-destructive flex items-center gap-1.5"
						>
							<AlertCircle className="h-4 w-4 shrink-0" />
							{error}
						</p>
					)}
				</div>
			</div>

			<DialogFooter className="px-6 py-4 bg-muted/30 border-t border-border/50 shrink-0">
				<Button type="button" variant="ghost" onClick={onClose}>
					Close
				</Button>
			</DialogFooter>
		</div>
	);
}

export default DataPortabilityTab;
