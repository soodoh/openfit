import { auditResults, palettes, tokensFor } from "./tokens.mjs";

const variants = Object.keys(palettes);
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const allowed = (key, options) =>
	options.includes(params.get(key)) ? params.get(key) : options[0];
const state = {
	variant: allowed("variant", variants),
	font: allowed("font", ["jakarta", "geist"]),
	view: allowed("mode", ["both", "light", "dark"]),
	compact: params.get("rhythm") === "compact",
	timer: 68,
};

const scale = [
	["caption", "12/16 · 600", "Set 3 of 4"],
	["small", "14/20 · 500", "Previous: 57.5 kg"],
	["body", "16/24 · 500", "Log set"],
	["section", "20/28 · 700", "Front squat"],
	["title", "24/32 · 700", "Lower body"],
	["page", "32/40 · 750", "Your training"],
	["metric", "40/44 · 750", "08:52"],
];

const style = (colors) =>
	Object.entries(colors)
		.map(([k, v]) => `--${k}:${v}`)
		.join(";");
const number = (value) => `<span class="numeric">${value}</span>`;
const status = (kind, icon, text) =>
	`<span class="badge ${kind}"><span aria-hidden="true">${icon}</span> ${text}</span>`;

function specimen(mode) {
	const colors = tokensFor(state.variant, mode);
	const name = mode === "light" ? "Light" : "Dark";
	return `<section class="preview" aria-label="${name} specimen" data-mode="${mode}" data-font="${state.font}" data-rhythm="${state.compact ? "compact" : "standard"}" style="${style(colors)}">
    <div class="preview-header"><strong>OpenFit</strong><span class="type-caption quiet">${name} specimen</span></div>
    <div class="specimen">
      <div class="stack">
        <div class="section-heading"><span class="type-small quiet">Strength training</span>${status("active", "●", "Active session")}</div>
        <h2 class="type-page">Lower body</h2>
      </div>
      <article class="card stack">
        <div class="section-heading"><h3 class="type-section">Front squat</h3><span class="type-small quiet numeric">Set 3 of 4</span></div>
        <div class="prior type-small"><span>${number("57.5")} kg × ${number("8")} reps</span>${status("completed", "✓", "Set logged")}</div>
        <div class="set stack">
          <div class="section-heading"><span class="type-caption current">Current set</span><span class="type-caption quiet">Last: ${number("57.5")} kg</span></div>
          <div class="fields">
            <label class="type-small">Weight (kg)<input aria-label="${name} weight (kg)" type="text" inputmode="decimal" value="60.0" class="numeric"></label>
            <label class="type-small">Reps<input aria-label="${name} reps" type="text" inputmode="numeric" value="8" class="numeric"></label>
          </div>
          <button class="local-button primary" type="button" data-log>Log set</button>
        </div>
      </article>
      <article class="card stack">
        <div class="section-heading"><h3 class="type-section">Weekly progress</h3>${status("progress", "↗", "New PR")}</div>
        <div class="section-heading"><span class="type-metric numeric">3<span class="type-title quiet">/4</span></span><span class="type-small quiet">workouts this week</span></div>
        <div class="progress-bar" role="progressbar" aria-label="Weekly workout goal" aria-valuemin="0" aria-valuemax="4" aria-valuenow="3"><span></span></div>
      </article>
      <article class="raised stack">
        <div class="section-heading"><h3 class="type-section">Rest timer</h3>${status("warning", "!", "Rest nearly over")}</div>
        <div class="section-heading"><strong class="type-title numeric clock">01:08</strong><button type="button" class="local-button action-link" data-tick>Try running digits</button></div>
      </article>
      <div class="danger-demo stack">
        ${status("destructive", "!", "Discard session")}
        <p class="type-small quiet">This removes the workout and its logged sets.</p>
        <button class="local-button dangerous" type="button" data-discard>Discard workout</button>
        <p class="type-caption quiet" data-message role="status">Sample actions only; nothing is saved or deleted.</p>
      </div>
    </div>
  </section>`;
}

function detail(mode) {
	const colors = tokensFor(state.variant, mode);
	const displayRatio = (value) => value.toFixed(2);
	return `<article>
    <h3>${mode === "light" ? "Light" : "Dark"}</h3>
    ${auditResults(colors)
			.map(({ name, min, pairs }) => {
				const lowest = pairs[0].ratio;
				return `<details><summary>${name}: <strong>${displayRatio(lowest)}:1</strong> minimum (${lowest >= min ? "pass" : "fail"})</summary>
        <ul>${pairs.map(({ fg, bg, ratio }) => `<li><code>${fg}</code> on / against <code>${bg}</code>: ${displayRatio(ratio)}:1</li>`).join("")}</ul></details>`;
			})
			.join("")}
    <details><summary>Exact color values</summary><dl class="swatches">
      ${Object.entries(colors)
				.map(
					([name, hex]) =>
						`<div><dt><span style="--swatch:${hex}"></span><code>${name}</code></dt><dd><code>${hex}</code></dd></div>`,
				)
				.join("")}
    </dl></details></article>`;
}

let timer;
function clearTimer() {
	clearInterval(timer);
	timer = undefined;
	document.querySelectorAll("[data-tick]").forEach((button) => {
		button.textContent = "Try running digits";
	});
}

function render() {
	clearTimer();
	state.timer = 68;
	const modes = state.view === "both" ? ["light", "dark"] : [state.view];
	$("variant").value = state.variant;
	$("font").value = state.font;
	$("view").value = state.view;
	$("density").setAttribute("aria-pressed", String(state.compact));
	$("density").textContent = state.compact
		? "Use standard rhythm"
		: "Show compact rhythm";
	$("summary").textContent =
		`${palettes[state.variant].name} — ${palettes[state.variant].note} ${state.compact ? "Compact" : "Standard"} rhythm.`;
	$("previews").dataset.view = state.view;
	$("previews").innerHTML = modes.map(specimen).join("");
	$("scale").innerHTML =
		`<div class="type-scale" data-font="${state.font}">${scale.map(([role, metrics, label]) => `<div><small>${role} · ${metrics}</small><span class="type-${role} numeric">${label}</span></div>`).join("")}</div>
  <p><strong>Spacing:</strong> 4 px base; 4 / 8 / 12 / 16 / 24 / 32 / 48 px steps. Standard uses 16 px card padding and 16 px between cards; compact uses 12 px for both. Both use 12 px internal gaps, a 24 px sample gutter (16 px on narrow screens), and 44 px minimum primary targets.</p>
  <p><strong>Radius:</strong> 8 px for inset strips, 12 px for fields and buttons, 16 px for current-set wells, 20 px for cards, 24 px for elevated surfaces, full for status badges and progress. <strong>Elevation:</strong> tonal step + subtle border for cards; tonal step + 0 10px 30px shadow (Light: 12% neutral ink, Dark: 28% black) for raised panels; no shadow on wells.</p>
  <p><strong>Numerals:</strong> proportional in copy; lining tabular digits in timers, weights, reps, and comparable statistics. Use stable-width timer readouts and right-aligned comparable numeric columns. No second font family required.</p>`;
	$("audit").innerHTML = modes.map(detail).join("");
	const next = new URL(location.href);
	next.searchParams.set("variant", state.variant);
	next.searchParams.set("font", state.font);
	next.searchParams.set("mode", state.view);
	next.searchParams.set("rhythm", state.compact ? "compact" : "standard");
	history.replaceState(null, "", next);
}

function cycle(step) {
	state.variant =
		variants[
			(variants.indexOf(state.variant) + step + variants.length) %
				variants.length
		];
	render();
}

$("variant").innerHTML = variants
	.map((key) => `<option value="${key}">${palettes[key].name}</option>`)
	.join("");
$("variant").onchange = (e) => {
	state.variant = e.target.value;
	render();
};
$("font").onchange = (e) => {
	state.font = e.target.value;
	render();
};
$("view").onchange = (e) => {
	state.view = e.target.value;
	render();
};
$("density").onclick = () => {
	state.compact = !state.compact;
	render();
};
$("previous").onclick = () => cycle(-1);
$("next").onclick = () => cycle(1);
window.addEventListener("keydown", (e) => {
	if (
		e.altKey ||
		e.ctrlKey ||
		e.metaKey ||
		e.shiftKey ||
		e.defaultPrevented ||
		e.target.closest?.("input, select, textarea, [contenteditable]")
	)
		return;
	if (e.key === "ArrowRight") cycle(1);
	if (e.key === "ArrowLeft") cycle(-1);
});

$("previews").onclick = (e) => {
	const button = e.target.closest("button");
	if (!button) return;
	const message = button.closest(".preview").querySelector("[data-message]");
	const action = button.hasAttribute("data-discard") ? "Discard" : "Log set";
	if (!button.hasAttribute("data-tick")) {
		message.textContent = `${action} pressed. This is only a visual sample.`;
		return;
	}
	if (timer) return clearTimer();
	document.querySelectorAll("[data-tick]").forEach((el) => {
		el.textContent = "Pause sample timer";
	});
	timer = setInterval(() => {
		state.timer = state.timer > 0 ? state.timer - 1 : 68;
		const seconds = String(state.timer % 60).padStart(2, "0");
		document.querySelectorAll(".clock").forEach((el) => {
			el.textContent = `0${Math.floor(state.timer / 60)}:${seconds}`;
		});
	}, 1000);
};

render();
