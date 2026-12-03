import { eq } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";

type SetUnitIds = {
	repetitionUnitId: string;
	weightUnitId: string;
};

export async function resolveSetUnitIds(
	userId: string,
	{ repetitionUnitId, weightUnitId }: Partial<SetUnitIds> = {},
): Promise<SetUnitIds | undefined> {
	if (repetitionUnitId === undefined || weightUnitId === undefined) {
		const profile = await db.query.userProfiles.findFirst({
			where: eq(schema.userProfiles.userId, userId),
		});
		repetitionUnitId ??=
			profile?.defaultRepetitionUnitId ??
			(await db.query.repetitionUnits.findMany({ limit: 1 }))[0]?.id;
		weightUnitId ??=
			profile?.defaultWeightUnitId ??
			(await db.query.weightUnits.findMany({ limit: 1 }))[0]?.id;
	}
	if (repetitionUnitId === undefined || weightUnitId === undefined) {
		return undefined;
	}
	return { repetitionUnitId, weightUnitId };
}
