import { createFileRoute } from "@tanstack/react-router";
import { requireAdmin } from "@/lib/auth-middleware";
import { parseSearchParams } from "@/lib/request-helpers";
import { uploadDeleteQuerySchema } from "@/lib/request-schemas";
import {
	deleteUploadedFile,
	saveUploadedFile,
	UploadValidationError,
} from "@/lib/uploads";

// POST /api/upload - Upload a file
// DELETE /api/upload - Delete a file
export const Route = createFileRoute("/api/upload")({
	server: {
		handlers: {
			POST: async ({ request }: { request: Request }) => {
				try {
					await requireAdmin(request);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json({ error: "Unauthorized" }, { status: 401 });
				}
				try {
					const formData = await request.formData();
					const file = formData.get("file");
					if (!(file instanceof File)) {
						return Response.json(
							{ error: "No file provided" },
							{ status: 400 },
						);
					}
					const saved = await saveUploadedFile(file);
					return Response.json(saved);
				} catch (error) {
					if (error instanceof UploadValidationError) {
						return Response.json(
							{ error: error.message },
							{ status: error.status },
						);
					}
					return Response.json(
						{ error: "Failed to upload file" },
						{ status: 500 },
					);
				}
			},
			DELETE: async ({ request }: { request: Request }) => {
				try {
					await requireAdmin(request);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json({ error: "Unauthorized" }, { status: 401 });
				}
				try {
					const { searchParams } = new URL(request.url);
					const { filename } = parseSearchParams(
						searchParams,
						uploadDeleteQuerySchema,
					);
					if (!filename) {
						return Response.json(
							{ error: "Filename is required" },
							{ status: 400 },
						);
					}
					const result = await deleteUploadedFile(filename);
					if (result === "invalid") {
						return Response.json(
							{ error: "Invalid filename" },
							{ status: 400 },
						);
					}
					if (result === "not_found") {
						return Response.json({ error: "File not found" }, { status: 404 });
					}
					return Response.json({ success: true });
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to delete file" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
