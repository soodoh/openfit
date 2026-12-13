import { eq } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { displayWeightUnit, type WeightUnitName } from "@/lib/personal-records";

/** The unit to show a user's records and volume in: their profile default, or lb. */
export async function loadDisplayWeightUnit(
	userId: string,
): Promise<WeightUnitName> {
	const [profile] = await db
		.select({ unitName: schema.weightUnits.name })
		.from(schema.userProfiles)
		.leftJoin(
			schema.weightUnits,
			eq(schema.userProfiles.defaultWeightUnitId, schema.weightUnits.id),
		)
		.where(eq(schema.userProfiles.userId, userId))
		.limit(1);
	return displayWeightUnit(profile?.unitName);
}
