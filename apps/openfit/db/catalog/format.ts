import { z } from "zod";
import {
	ExerciseForceEnum,
	ExerciseLevelEnum,
	ExerciseLoadTypeEnum,
	ExerciseMechanicEnum,
} from "@/db/schema/exercise-types";
import type { CatalogLookups } from "./lookups";

/** What a `catalogKey` looks like, for exercises and lookups alike. */
export const CATALOG_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const key = z
	.string()
	.regex(CATALOG_KEY, "must be lowercase words joined by single hyphens");
const text = z
	.string()
	.regex(/^\S+(?: \S+)*$/, "must be words with single spaces between them");

/**
 * One file in `exercises/`; `docs/exercise-catalog.md` describes the fields.
 * Every field but `retired` is required, so that nothing is left out by
 * accident: one that doesn't apply is `null` or an empty list.
 */
export const catalogExerciseSchema = z.strictObject({
	catalogKey: key,
	name: text,
	category: key,
	equipment: key.nullable(),
	aliases: z.array(z.strictObject({ alias: text, importDefault: z.boolean() })),
	loadType: z.enum(ExerciseLoadTypeEnum),
	trainingTypeOf: key.nullable(),
	watch: z
		.strictObject({
			healthkit: z
				.string()
				.regex(/^[a-z]+(?:[A-Z][a-z]*)*$/, "must be a HealthKit type name"),
			location: z.enum(["indoor", "outdoor", "pool", "openWater"]).nullable(),
			healthConnect: z
				.string()
				.regex(/^[A-Z]+(?:_[A-Z]+)*$/, "must be a Health Connect type name"),
		})
		.nullable(),
	primaryMuscles: z.array(key),
	secondaryMuscles: z.array(key),
	level: z.enum(ExerciseLevelEnum),
	force: z.enum(ExerciseForceEnum).nullable(),
	mechanic: z.enum(ExerciseMechanicEnum).nullable(),
	instructions: z.array(text),
	noInstructionsReason: z.enum(["not-needed", "missing"]).nullable(),
	unassistedVersion: key.nullable(),
	retired: z.literal(true).optional(),
});

export type CatalogExercise = z.infer<typeof catalogExerciseSchema>;

/** The combined file that seeding uses. */
export type Catalog = CatalogLookups & {
	/** The version of the app it was built with. */
	version: string;
	/** Sorted by key, with the retired ones among them. */
	exercises: CatalogExercise[];
};

/**
 * Where the files of `public/catalog-images/` are served. `vite.config.ts` sets
 * their cache header under the same address, which it can't import from here.
 */
export const CATALOG_IMAGE_URL_PREFIX = "/catalog-images/";

/** The addresses of an exercise's catalog illustration. */
export type CatalogIllustration = {
	/** The start pose, or the only one, and then the end pose. */
	slides: string[];
	thumbnail: string;
};

/**
 * The file the server finds illustrations in, by `catalogKey`. Exercises
 * without an illustration are left out.
 */
export type IllustrationManifest = Record<string, CatalogIllustration>;
