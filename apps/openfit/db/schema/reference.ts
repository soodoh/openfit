import {
	integer,
	primaryKey,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";
import { catalogKey, retiredAt } from "./catalog-key";

export const repetitionUnits = sqliteTable("repetition_units", {
	id: text("id").primaryKey(),
	name: text("name").notNull().unique(),
	catalogKey: catalogKey(),
	retiredAt: retiredAt(),
	createdAt: integer("created_at", { mode: "timestamp" })
		.notNull()
		.$defaultFn(() => new Date()),
});

export const weightUnits = sqliteTable("weight_units", {
	id: text("id").primaryKey(),
	name: text("name").notNull().unique(),
	catalogKey: catalogKey(),
	retiredAt: retiredAt(),
	createdAt: integer("created_at", { mode: "timestamp" })
		.notNull()
		.$defaultFn(() => new Date()),
});

export const equipment = sqliteTable("equipment", {
	id: text("id").primaryKey(),
	name: text("name").notNull().unique(),
	catalogKey: catalogKey(),
	retiredAt: retiredAt(),
	createdAt: integer("created_at", { mode: "timestamp" })
		.notNull()
		.$defaultFn(() => new Date()),
});

export const muscleGroups = sqliteTable("muscle_groups", {
	id: text("id").primaryKey(),
	name: text("name").notNull().unique(),
	catalogKey: catalogKey(),
	retiredAt: retiredAt(),
	createdAt: integer("created_at", { mode: "timestamp" })
		.notNull()
		.$defaultFn(() => new Date()),
});

export const categories = sqliteTable("categories", {
	id: text("id").primaryKey(),
	name: text("name").notNull().unique(),
	catalogKey: catalogKey(),
	retiredAt: retiredAt(),
	createdAt: integer("created_at", { mode: "timestamp" })
		.notNull()
		.$defaultFn(() => new Date()),
});

/**
 * Built-in lookups this instance has already had, and the row each one became. Seeding never
 * creates them again, so one an administrator renamed or deleted does not come back.
 */
export const seededLookups = sqliteTable(
	"seeded_lookups",
	{
		type: text("type", {
			enum: [
				"equipment",
				"categories",
				"muscleGroups",
				"repetitionUnits",
				"weightUnits",
			],
		}).notNull(),
		/** The name the lookup was seeded under, whatever its row is called now. */
		name: text("name").notNull(),
		/** Not a foreign key: the record has to outlive a deleted row. */
		lookupId: text("lookup_id").notNull(),
	},
	(table) => [primaryKey({ columns: [table.type, table.name] })],
);

/** The **Exercise catalog** this instance last synced. Has at most one row. */
export const catalogSync = sqliteTable("catalog_sync", {
	id: integer("id").primaryKey(),
	/** The OpenFit version the catalog came with. */
	version: text("version").notNull(),
});

/**
 * Split equipment that gyms with the original have been given. It outlives the
 * equipment, so that they don't get it again if the catalog retires it and
 * brings it back.
 */
export const catalogEquipmentSplits = sqliteTable("catalog_equipment_splits", {
	/** The key of the new equipment. */
	catalogKey: text("catalog_key").primaryKey(),
});

export type RepetitionUnit = typeof repetitionUnits.$inferSelect;
export type NewRepetitionUnit = typeof repetitionUnits.$inferInsert;
export type WeightUnit = typeof weightUnits.$inferSelect;
export type NewWeightUnit = typeof weightUnits.$inferInsert;
export type Equipment = typeof equipment.$inferSelect;
export type NewEquipment = typeof equipment.$inferInsert;
export type MuscleGroup = typeof muscleGroups.$inferSelect;
export type NewMuscleGroup = typeof muscleGroups.$inferInsert;
export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
