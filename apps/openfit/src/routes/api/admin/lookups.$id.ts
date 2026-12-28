import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { requireAdmin } from "@/lib/auth-middleware";
import { parseJsonBody, parseSearchParams } from "@/lib/request-helpers";
import {
	adminLookupDeleteQuerySchema,
	adminLookupMutationSchema,
} from "@/lib/request-schemas";

const tableMap = {
	equipment: schema.equipment,
	categories: schema.categories,
	muscleGroups: schema.muscleGroups,
	repetitionUnits: schema.repetitionUnits,
	weightUnits: schema.weightUnits,
};

function getLookupTable(type: keyof typeof tableMap) {
	return tableMap[type];
}

/** The **Exercise catalog** owns its rows, so they stay as it ships them. */
async function isBuiltIn(
	table: ReturnType<typeof getLookupTable>,
	id: string,
): Promise<boolean> {
	const [row] = await db
		.select({ catalogKey: table.catalogKey })
		.from(table)
		.where(eq(table.id, id));
	return Boolean(row?.catalogKey);
}

function builtInRefusal(action: "renamed" | "deleted"): Response {
	return Response.json(
		{ error: `Built-in entries can't be ${action}` },
		{ status: 403 },
	);
}

export const Route = createFileRoute("/api/admin/lookups/$id")({
	server: {
		handlers: {
			PATCH: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				try {
					await requireAdmin(request);
					const { id } = params;
					const body = await parseJsonBody(request, adminLookupMutationSchema);
					const table = getLookupTable(body.type);
					if (await isBuiltIn(table, id)) {
						return builtInRefusal("renamed");
					}
					await db
						.update(table)
						.set({ name: body.name })
						.where(eq(table.id, id));
					return Response.json({ success: true });
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to update lookup" },
						{ status: 500 },
					);
				}
			},
			DELETE: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				try {
					await requireAdmin(request);
					const { id } = params;
					const { searchParams } = new URL(request.url);
					const { type } = parseSearchParams(
						searchParams,
						adminLookupDeleteQuerySchema,
					);
					const table = getLookupTable(type);
					if (await isBuiltIn(table, id)) {
						return builtInRefusal("deleted");
					}
					await db.delete(table).where(eq(table.id, id));
					return Response.json({ success: true });
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to delete lookup" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
