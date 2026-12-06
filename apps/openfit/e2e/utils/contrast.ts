import type { Locator } from "@playwright/test";

/** Sample rendered text and its ancestor backgrounds, including alpha. */
export function textContrast(locator: Locator): Promise<number> {
	return locator.evaluate((element) => {
		const context = document.createElement("canvas").getContext("2d");
		if (!context) throw new Error("Cannot measure rendered contrast");
		const layers = [];
		for (
			let layer: Element | null = element;
			layer;
			layer = layer.parentElement
		) {
			layers.unshift(getComputedStyle(layer).backgroundColor);
		}
		const paint = (color: string) => {
			context.fillStyle = color;
			context.fillRect(0, 0, 1, 1);
		};
		const luminance = () => {
			const [r, g, b] = Array.from(
				context.getImageData(0, 0, 1, 1).data,
				(value) => {
					const srgb = value / 255;
					return srgb <= 0.04045
						? srgb / 12.92
						: ((srgb + 0.055) / 1.055) ** 2.4;
				},
			);
			return 0.2126 * r + 0.7152 * g + 0.0722 * b;
		};
		layers.forEach(paint);
		const background = luminance();
		paint(getComputedStyle(element).color);
		const foreground = luminance();
		return (
			(Math.max(background, foreground) + 0.05) /
			(Math.min(background, foreground) + 0.05)
		);
	});
}
