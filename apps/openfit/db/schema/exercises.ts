import { sql } from "drizzle-orm";
import {
	type AnySQLiteColumn,
	index,
	integer,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { ExerciseParts } from "@/db/catalog/exercise-parts";
import { users } from "./auth";
import { catalogKey, retiredAt } from "./catalog-key";
import { categories, equipment, muscleGroups } from "./reference";

export * from "./exercise-types";

export const exercises = sqliteTable(
	"exercises",
	{
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		catalogKey: catalogKey(),
		equipmentId: text("equipment_id").references(() => equipment.id),
		force: text("force", { enum: ["push", "pull", "static"] }),
		level: text("level", { enum: ["beginner", "intermediate", "expert"] })
			.notNull()
			.default("beginner"),
		mechanic: text("mechanic", { enum: ["compound", "isolation"] }),
		loadType: text("load_type", {
			enum: ["external", "assisted", "bodyweight"],
		})
			.notNull()
			.default("external"),
		categoryId: text("category_id")
			.notNull()
			.references(() => categories.id),
		createdByUserId: text("created_by_user_id").references(() => users.id, {
			onDelete: "cascade",
		}),
		/**
		 * The exercise an assisted one works towards. It stays stored, but unused, while
		 * the load types of the two don't fit, so read it through `exercise-catalog.ts`.
		 */
		unassistedVersionId: text("unassisted_version_id").references(
			(): AnySQLiteColumn => exercises.id,
			{ onDelete: "set null" },
		),
		/** Set when an administrator or user removed the exercise, but it had to be kept. */
		archivedAt: integer("archived_at", { mode: "timestamp" }),
		/** Apart from `archivedAt`, so that a removed one stays so if the catalog brings it back. */
		retiredAt: retiredAt(),
		createdAt: integer("created_at", { mode: "timestamp" })
			.notNull()
			.$defaultFn(() => new Date()),
		updatedAt: integer("updated_at", { mode: "timestamp" })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(table) => [
		index("exercises_created_by_user_id_idx").on(table.createdByUserId),
		index("exercises_name_idx").on(table.name),
		index("exercises_unassisted_version_id_idx").on(table.unassistedVersionId),
	],
);

// Junction table for primary muscles
export const exercisePrimaryMuscles = sqliteTable(
	"exercise_primary_muscles",
	{
		id: text("id").primaryKey(),
		exerciseId: text("exercise_id")
			.notNull()
			.references(() => exercises.id, { onDelete: "cascade" }),
		muscleGroupId: text("muscle_group_id")
			.notNull()
			.references(() => muscleGroups.id, { onDelete: "cascade" }),
	},
	(table) => [
		index("exercise_primary_muscles_exercise_id_idx").on(table.exerciseId),
	],
);

// Junction table for secondary muscles
export const exerciseSecondaryMuscles = sqliteTable(
	"exercise_secondary_muscles",
	{
		id: text("id").primaryKey(),
		exerciseId: text("exercise_id")
			.notNull()
			.references(() => exercises.id, { onDelete: "cascade" }),
		muscleGroupId: text("muscle_group_id")
			.notNull()
			.references(() => muscleGroups.id, { onDelete: "cascade" }),
	},
	(table) => [
		index("exercise_secondary_muscles_exercise_id_idx").on(table.exerciseId),
	],
);

// Exercise instructions (ordered list)
export const exerciseInstructions = sqliteTable(
	"exercise_instructions",
	{
		id: text("id").primaryKey(),
		exerciseId: text("exercise_id")
			.notNull()
			.references(() => exercises.id, { onDelete: "cascade" }),
		order: integer("order").notNull(),
		instruction: text("instruction").notNull(),
	},
	(table) => [
		index("exercise_instructions_exercise_id_idx").on(table.exerciseId),
	],
);

// Exercise images
export const exerciseImages = sqliteTable(
	"exercise_images",
	{
		id: text("id").primaryKey(),
		exerciseId: text("exercise_id")
			.notNull()
			.references(() => exercises.id, { onDelete: "cascade" }),
		order: integer("order").notNull(),
		path: text("path").notNull(), // File path relative to uploads directory
		createdAt: integer("created_at", { mode: "timestamp" })
			.notNull()
			.$defaultFn(() => new Date()),
	},
	(table) => [index("exercise_images_exercise_id_idx").on(table.exerciseId)],
);

// Other terms people type for an exercise, for search and import only
export const exerciseAliases = sqliteTable(
	"exercise_aliases",
	{
		id: text("id").primaryKey(),
		exerciseId: text("exercise_id")
			.notNull()
			.references(() => exercises.id, { onDelete: "cascade" }),
		alias: text("alias").notNull(),
		/** The alias as it is matched. */
		normalizedAlias: text("normalized_alias").notNull(),
		/** Several exercises can share an alias; import resolves it to this one. */
		isImportDefault: integer("is_import_default", { mode: "boolean" })
			.notNull()
			.default(false),
	},
	(table) => [
		uniqueIndex("exercise_aliases_exercise_id_normalized_alias_unique").on(
			table.exerciseId,
			table.normalizedAlias,
		),
		uniqueIndex("exercise_aliases_import_default_unique")
			.on(table.normalizedAlias)
			.where(sql`${table.isImportDefault} = 1`),
	],
);

/**
 * What the last sync found in the **Exercise catalog** for a **Built-in
 * exercise**. A part that differs from this is an administrator's edit, and one
 * that is missing counts as not edited. In a table of its own, because
 * exercises are read far more often than synced.
 */
export const exerciseSyncedParts = sqliteTable("exercise_synced_parts", {
	exerciseId: text("exercise_id")
		.primaryKey()
		.references(() => exercises.id, { onDelete: "cascade" }),
	parts: text("parts", { mode: "json" })
		.$type<Partial<ExerciseParts>>()
		.notNull(),
});

/**
 * Exercise catalog names this instance has already had. Seeding never creates them again, so
 * a built-in exercise an administrator deleted or renamed does not come back.
 */
export const seededExerciseNames = sqliteTable("seeded_exercise_names", {
	name: text("name").primaryKey(),
});

export type Exercise = typeof exercises.$inferSelect;
export type NewExercise = typeof exercises.$inferInsert;
export type ExercisePrimaryMuscle = typeof exercisePrimaryMuscles.$inferSelect;
export type ExerciseSecondaryMuscle =
	typeof exerciseSecondaryMuscles.$inferSelect;
export type ExerciseInstruction = typeof exerciseInstructions.$inferSelect;
export type ExerciseImage = typeof exerciseImages.$inferSelect;
