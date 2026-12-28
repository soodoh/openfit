import {
	type AnySQLiteColumn,
	index,
	integer,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";
import { users } from "./auth";
import { categories, equipment, muscleGroups } from "./reference";

export * from "./exercise-types";

export const exercises = sqliteTable(
	"exercises",
	{
		id: text("id").primaryKey(),
		name: text("name").notNull(),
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
		/** Set when the exercise was retired because workout sets still use it. */
		archivedAt: integer("archived_at", { mode: "timestamp" }),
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
