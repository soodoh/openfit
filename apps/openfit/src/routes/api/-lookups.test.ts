import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "@/db/schema";

const fixture = vi.hoisted(() => ({
	database: undefined as import("@/test/test-db").TestDatabase | undefined,
}));

vi.mock("@/db", async () => {
	const { createTestDatabase } = await import("@/test/test-db");
	fixture.database = await createTestDatabase();
	return { db: fixture.database.db };
});

import CategoriesRoute from "@/routes/api/lookups/categories";
import EquipmentRoute from "@/routes/api/lookups/equipment";
import MuscleGroupsRoute from "@/routes/api/lookups/muscle-groups";
import UnitsRoute from "@/routes/api/lookups/units";

type Handlers = { GET: () => Promise<Response> };

const categoriesHandlers = CategoriesRoute.options.server?.handlers as Handlers;
const equipmentHandlers = EquipmentRoute.options.server?.handlers as Handlers;
const muscleGroupsHandlers = MuscleGroupsRoute.options.server
	?.handlers as Handlers;
const unitsHandlers = UnitsRoute.options.server?.handlers as Handlers;

function database() {
	if (!fixture.database) {
		throw new Error("test database was not created");
	}
	return fixture.database;
}

async function get(handlers: Handlers) {
	const response = await handlers.GET();
	return { status: response.status, body: await response.json() };
}

const CREATED_AT = new Date("2026-01-01T00:00:00.000Z");

/**
 * Lookup rows for `names`, given in name order. Their ids sort the other way, so
 * ordering by the wrong column shows.
 */
const lookupRows = (names: string[]) =>
	names.map((name, index) => ({
		id: `lookup_${99 - index}`,
		name,
		createdAt: CREATED_AT,
	}));
/** A row as the routes send it. */
const sent = (row: ReturnType<typeof lookupRows>[number]) => ({
	...row,
	createdAt: row.createdAt.toISOString(),
});

beforeEach(() => database().reset());

afterAll(() => database().close());

describe.each([
	{
		lookup: "categories",
		handlers: categoriesHandlers,
		table: schema.categories,
		names: ["Barbell", "Cardio"],
	},
	{
		lookup: "equipment",
		handlers: equipmentHandlers,
		table: schema.equipment,
		names: ["Barbell", "Dumbbell"],
	},
	{
		lookup: "muscle-groups",
		handlers: muscleGroupsHandlers,
		table: schema.muscleGroups,
		names: ["Chest", "Triceps"],
	},
])("GET /api/lookups/$lookup", ({ handlers, table, names }) => {
	it("returns them ordered by name", async () => {
		const rows = lookupRows(names);
		await database().db.insert(table).values(rows.toReversed());

		await expect(get(handlers)).resolves.toEqual({
			status: 200,
			body: rows.map(sent),
		});
	});
});

describe("GET /api/lookups/units", () => {
	it("returns repetition and weight units in a single payload, each ordered by name", async () => {
		const repetitionUnits = lookupRows(["reps", "seconds"]);
		const weightUnits = lookupRows(["kg", "lb"]);
		await database()
			.db.insert(schema.repetitionUnits)
			.values(repetitionUnits.toReversed());
		await database()
			.db.insert(schema.weightUnits)
			.values(weightUnits.toReversed());

		await expect(get(unitsHandlers)).resolves.toEqual({
			status: 200,
			body: {
				repetitionUnits: repetitionUnits.map(sent),
				weightUnits: weightUnits.map(sent),
			},
		});
	});
});
