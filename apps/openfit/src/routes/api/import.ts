import { createFileRoute } from "@tanstack/react-router";
import { requireAuth } from "@/lib/auth-middleware";
import { DataImportError, importUserData } from "@/lib/data-portability";
import { parseJsonBody } from "@/lib/request-helpers";
import { importDataSchema } from "@/lib/request-schemas";

export const Route = createFileRoute("/api/import")({
	server: {
		handlers: {
			POST: async ({ request }: { request: Request }) => {
				try {
					const session = await requireAuth(request);
					const body = await parseJsonBody(request, importDataSchema);
					return Response.json(importUserData(session.user.id, body));
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					if (error instanceof DataImportError) {
						return Response.json({ error: error.message }, { status: 400 });
					}
					return Response.json(
						{ error: "Failed to import data" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
