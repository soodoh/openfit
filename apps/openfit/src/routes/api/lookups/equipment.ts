import { createFileRoute } from "@tanstack/react-router";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { serializeLookup } from "@/lib/contracts/lookup";
// GET /api/lookups/equipment - Get all equipment
export const Route = createFileRoute("/api/lookups/equipment")({
	server: {
		handlers: {
			GET: async () => {
				const equipment = await db.query.equipment.findMany({
					columns: { catalogKey: false },
					orderBy: asc(schema.equipment.name),
				});
				return Response.json(equipment.map(serializeLookup));
			},
		},
	},
});

export default Route;
