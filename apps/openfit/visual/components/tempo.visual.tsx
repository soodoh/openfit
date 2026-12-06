import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spotter } from "@/components/ui/spotter";
import "@/styles/globals.css";

function TempoSpecimen() {
	return (
		<section
			aria-label="Tempo foundations"
			className="w-xl space-y-4 bg-background p-6"
		>
			<Spotter />
			<h1 className="text-tempo-page">Tempo foundations</h1>
			<div className="grid grid-cols-2 gap-4">
				<article
					aria-label="Workout set"
					className="space-y-3 rounded-card border bg-card p-4 text-card-foreground"
				>
					<h2 className="text-tempo-title">Current set</h2>
					<div className="space-y-1 rounded-well bg-muted p-3">
						<p className="text-tempo-caption text-quiet-foreground">
							Remaining rest
						</p>
						<p className="text-tempo-metric lining-nums tabular-nums">
							<span>01:11</span>
						</p>
						<p className="text-tempo-body lining-nums tabular-nums">
							62.5 kg · 8 reps
						</p>
					</div>
					<p className="text-tempo-small text-muted-foreground">
						Next: working set
					</p>
					<div>
						<label htmlFor="tempo-weight" className="text-tempo-small">
							Weight (kg)
						</label>
						<Input
							id="tempo-weight"
							className="mt-1 text-right lining-nums tabular-nums"
							defaultValue="62.5"
						/>
					</div>
					<Button className="w-full">Log set</Button>
				</article>
				<aside
					aria-label="Workout progress"
					className="space-y-3 rounded-raised border bg-popover p-4 text-popover-foreground shadow-raised"
				>
					<h2 className="text-tempo-section">Workout progress</h2>
					<ul className="space-y-2 text-tempo-small">
						<li className="rounded-inset bg-active-bg px-3 py-1 text-active-fg">
							Active workout
						</li>
						<li className="rounded-inset bg-completed-bg px-3 py-1 text-completed-fg">
							Set logged
						</li>
						<li className="rounded-inset bg-progress-bg px-3 py-1 text-progress-fg">
							Personal record
						</li>
						<li className="rounded-inset bg-warning-bg px-3 py-1 text-warning-fg">
							Rest timer paused
						</li>
						<li className="rounded-inset bg-destructive-bg px-3 py-1 text-destructive-fg">
							Set not saved
						</li>
					</ul>
					<div
						role="progressbar"
						aria-label="Workout sets logged"
						aria-valuenow={50}
						className="h-2 rounded-full bg-progress-track"
					>
						<div className="h-full w-1/2 rounded-full bg-progress-fg" />
					</div>
					<Button variant="destructive" className="w-full">
						Discard set
					</Button>
				</aside>
			</div>
		</section>
	);
}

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

function expectContrast(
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

test.each(["light", "dark"] as const)(
	"Tempo foundations in %s",
	async (mode) => {
		const root = document.documentElement;
		const originalClass = root.className;
		root.classList.remove("light", "dark");
		root.classList.add(mode);
		try {
			const screen = await render(<TempoSpecimen />);
			await document.fonts.ready;
			const logo = new Image();
			logo.src = "/logo.svg";
			await logo.decode();
			const region = screen.getByRole("region", { name: "Tempo foundations" });
			const canvas = getComputedStyle(region.element()).backgroundColor;
			expect(canvas).toBe(
				mode === "dark" ? "rgb(25, 21, 37)" : "rgb(244, 241, 250)",
			);
			const wordmark = screen.getByText("OpenFit", { exact: true }).element();
			const mark = wordmark.querySelector("svg");
			if (!mark) throw new Error("Missing Spotter mark");
			expectContrast("Spotter", getComputedStyle(mark).fill, canvas, 3);
			expectContrast("Wordmark", getComputedStyle(wordmark).color, canvas, 4.5);

			const card = getComputedStyle(
				screen.getByRole("article", { name: "Workout set" }).element(),
			);
			const raised = getComputedStyle(
				screen
					.getByRole("complementary", { name: "Workout progress" })
					.element(),
			);
			for (const surface of [card, raised]) {
				expectContrast(
					"Main copy",
					surface.color,
					surface.backgroundColor,
					4.5,
				);
			}
			const caption = screen.getByText("Remaining rest").element();
			if (!caption.parentElement) throw new Error("Missing inset well");
			expectContrast(
				"Quiet copy",
				getComputedStyle(caption).color,
				getComputedStyle(caption.parentElement).backgroundColor,
				4.5,
			);
			expectContrast(
				"Supporting copy",
				getComputedStyle(screen.getByText("Next: working set").element()).color,
				card.backgroundColor,
				4.5,
			);
			for (const state of screen.getByRole("listitem").elements()) {
				const style = getComputedStyle(state);
				expectContrast(
					state.textContent ?? "State",
					style.color,
					style.backgroundColor,
					4.5,
				);
			}
			const progress = screen.getByRole("progressbar").element();
			if (!progress.firstElementChild) throw new Error("Missing progress fill");
			expectContrast(
				"Progress fill",
				getComputedStyle(progress.firstElementChild).backgroundColor,
				getComputedStyle(progress).backgroundColor,
				3,
			);

			const field = screen.getByRole("textbox", { name: "Weight (kg)" });
			const inputStyle = getComputedStyle(field.element());
			expectContrast(
				"Field edge",
				inputStyle.borderTopColor,
				card.backgroundColor,
				3,
			);
			await userEvent.tab();
			await expect.element(field).toHaveFocus();
			expect(inputStyle.outlineWidth).toBe("2px");
			expect(inputStyle.outlineOffset).toBe("2px");
			expectContrast(
				"Focus outline",
				inputStyle.outlineColor,
				card.backgroundColor,
				3,
			);

			const metric = screen.getByText("01:11", { exact: true }).element();
			expect(
				document.fonts.check('750 40px "Plus Jakarta Sans Variable"'),
			).toBe(true);
			expect(getComputedStyle(metric).fontVariantNumeric).toBe(
				"lining-nums tabular-nums",
			);
			const initialWidth = metric.getBoundingClientRect().width;
			metric.textContent = "08:58";
			expect(metric.getBoundingClientRect().width).toBe(initialWidth);
			metric.textContent = "01:11";
			await expect
				.element(region)
				.toMatchScreenshot(`tempo-foundations-${mode}`);

			for (const [name, surrounding] of [
				["Log set", card],
				["Discard set", raised],
			] as const) {
				const action = screen.getByRole("button", { name });
				const style = getComputedStyle(action.element());
				const baseColor = style.backgroundColor;
				expectContrast(`${name} label`, style.color, baseColor, 4.5);
				expectContrast(
					`${name} fill`,
					baseColor,
					surrounding.backgroundColor,
					3,
				);
				await userEvent.hover(action);
				await expect.poll(() => style.backgroundColor).not.toBe(baseColor);
				// Let the real transition complete before measuring the hover pairing.
				await Promise.all(
					action
						.element()
						.getAnimations()
						.map((animation) => animation.finished),
				);
				expectContrast(
					`${name} hover label`,
					style.color,
					style.backgroundColor,
					4.5,
				);
				expectContrast(
					`${name} hover fill`,
					style.backgroundColor,
					surrounding.backgroundColor,
					3,
				);
			}
		} finally {
			root.className = originalClass;
		}
	},
);
