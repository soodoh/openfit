import { createFileRoute } from "@tanstack/react-router";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { serializeLookup } from "@/lib/contracts/lookup";
// GET /api/lookups/units - Get all units (repetition and weight)
export const Route = createFileRoute("/api/lookups/units")({
	server: {
		handlers: {
			GET: async () => {
				const [repetitionUnits, weightUnits] = await Promise.all([
					db.query.repetitionUnits.findMany({
						columns: { catalogKey: false },
						orderBy: asc(schema.repetitionUnits.name),
					}),
					db.query.weightUnits.findMany({
						columns: { catalogKey: false },
						orderBy: asc(schema.weightUnits.name),
					}),
				]);
				return Response.json({
					repetitionUnits: repetitionUnits.map(serializeLookup),
					weightUnits: weightUnits.map(serializeLookup),
				});
			},
		},
	},
});

export default Route;
