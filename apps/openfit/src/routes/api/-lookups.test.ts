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

/** A lookup row, with its name as its id. */
const row = (name: string) => ({ id: name, name, createdAt: CREATED_AT });
/** That row as the routes send it. */
const sent = (name: string) => ({
	id: name,
	name,
	createdAt: CREATED_AT.toISOString(),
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
		await database().db.insert(table).values(names.toReversed().map(row));

		await expect(get(handlers)).resolves.toEqual({
			status: 200,
			body: names.map(sent),
		});
	});
});

describe("GET /api/lookups/units", () => {
	it("returns repetition and weight units in a single payload, each ordered by name", async () => {
		await database()
			.db.insert(schema.repetitionUnits)
			.values(["seconds", "reps"].map(row));
		await database()
			.db.insert(schema.weightUnits)
			.values(["lb", "kg"].map(row));

		await expect(get(unitsHandlers)).resolves.toEqual({
			status: 200,
			body: {
				repetitionUnits: ["reps", "seconds"].map(sent),
				weightUnits: ["kg", "lb"].map(sent),
			},
		});
	});
});
