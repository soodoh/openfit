export function parseSetDraft(
	raw: string,
	integer: boolean,
): number | undefined {
	const value = raw.trim();
	if (!(integer ? /^\d+$/ : /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/).test(value)) {
		return undefined;
	}
	const number = Number(value.replace(",", "."));
	return (integer ? Number.isSafeInteger(number) : Number.isFinite(number))
		? number
		: undefined;
}
