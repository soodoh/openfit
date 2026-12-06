import { expect } from "vitest";

// WCAG relative luminance, using the computed opaque sRGB colors rendered by Chromium.
function luminance(rgb: string) {
	const parts = rgb.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
	if (!parts) throw new Error(`Expected an opaque sRGB color, received ${rgb}`);
	const [r, g, b] = parts.slice(1).map((value) => {
		const srgb = Number(value) / 255;
		return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function expectContrast(
	label: string,
	a: string,
	b: string,
	threshold: number,
) {
	const [darker, lighter] = [luminance(a), luminance(b)].sort((x, y) => x - y);
	expect((lighter + 0.05) / (darker + 0.05), label).toBeGreaterThanOrEqual(
		threshold,
	);
}
