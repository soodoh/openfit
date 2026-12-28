import type { ReferenceLookup } from "@/lib/types";

/**
 * What a picker or filter offers: the lookups the Exercise catalog has not
 * retired, and the retired ones `inUse` by what is being edited or filtered.
 */
export function offeredLookups<
	T extends Pick<ReferenceLookup, "id" | "retired">,
>(
	lookups: readonly T[],
	inUse: ReadonlyArray<string | null | undefined> = [],
): T[] {
	return lookups.filter(
		(lookup) => !lookup.retired || inUse.includes(lookup.id),
	);
}
