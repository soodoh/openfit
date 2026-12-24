/**
 * The set types and set group types. The columns, request schemas, import and
 * export formats and client types all derive from these. Imports nothing, so
 * browser code can load it.
 */

export const SetTypeEnum = {
	NORMAL: "NORMAL",
	WARMUP: "WARMUP",
	DROPSET: "DROPSET",
	FAILURE: "FAILURE",
} as const;
export type SetType = (typeof SetTypeEnum)[keyof typeof SetTypeEnum];

export const SetGroupTypeEnum = {
	NORMAL: "NORMAL",
	SUPERSET: "SUPERSET",
} as const;
export type SetGroupType =
	(typeof SetGroupTypeEnum)[keyof typeof SetGroupTypeEnum];
