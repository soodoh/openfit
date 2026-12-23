import { createFileRoute } from "@tanstack/react-router";
import { requireAuth } from "@/lib/auth-middleware";
import { type DataFormat, exportUserData } from "@/lib/data-portability";
import { parseSearchParams } from "@/lib/request-helpers";
import { exportQuerySchema } from "@/lib/request-schemas";

const CONTENT_TYPE: Record<DataFormat, string> = {
	json: "application/json; charset=utf-8",
	csv: "text/csv; charset=utf-8",
};

export const Route = createFileRoute("/api/export")({
	server: {
		handlers: {
			GET: async ({ request }: { request: Request }) => {
				try {
					const session = await requireAuth(request);
					const { searchParams } = new URL(request.url);
					const { format } = parseSearchParams(searchParams, exportQuerySchema);
					const dateStamp = new Date().toISOString().slice(0, 10);

					return new Response(exportUserData(session.user.id, format), {
						status: 200,
						headers: {
							"Content-Type": CONTENT_TYPE[format],
							"Content-Disposition": `attachment; filename="openfit-export-${dateStamp}.${format}"`,
						},
					});
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to export data" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
