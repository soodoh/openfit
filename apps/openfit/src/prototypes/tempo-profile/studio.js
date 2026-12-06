// Throwaway: no app auth, storage, file reads, downloads, or mutations.
const modal = document.querySelector("#profile");
const frame = document.querySelector("#frame");
const openProfile = document.querySelector("#open-profile");
const params = new URLSearchParams(location.search);
const osDark = matchMedia("(prefers-color-scheme: dark)");
const layouts = { A: "Long sheet", B: "Sections", C: "Directory" };
const sections = { settings: "Settings", equipment: "Equipment", data: "Data" };
const descriptions = {
	settings: "Workout defaults and appearance",
	equipment: "Manage gyms and their equipment",
	data: "Export or import workout data",
};
const catalog = [
	"Barbell",
	"Bench",
	"Cable machine",
	"Dumbbells",
	"Kettlebell",
	"Pull-up bar",
	"Resistance bands",
	"Squat rack",
];
let variant = Object.hasOwn(layouts, params.get("variant"))
	? params.get("variant")
	: "B";
let saved = { reps: "Repetitions", weight: "lb", theme: "System" };
let prefs = { ...saved };
let gyms = [
	{
		id: "downtown",
		name: "Downtown Strength",
		gear: ["Barbell", "Bench", "Cable machine", "Dumbbells", "Squat rack"],
	},
	{
		id: "home",
		name: "Home gym",
		gear: ["Dumbbells", "Kettlebell", "Resistance bands"],
	},
];
let defaultGym = "downtown";
let previewTheme = params.get("theme") ?? saved.theme.toLowerCase();
let section = "settings";
let task = null;
let gymMenu = null;
let gymStatus = "";
let exportState = null;
let importState = null;
let sampleFiles = false;
let returnScroll = 0;
let serial = 0;
const esc = (value) =>
	String(value).replace(
		/[&<>"']/g,
		(c) =>
			({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
				c
			],
	);
const dirtySettings = () =>
	Object.keys(prefs).some((key) => prefs[key] !== saved[key]);
const dirtyGym = () =>
	task?.kind === "edit" &&
	(task.name !== (task.gym?.name ?? "") ||
		[...task.gear].sort().join("|") !==
			[...(task.gym?.gear ?? [])].sort().join("|"));
const button = (label, action, style = "", extra = "") =>
	`<button type="button" class="${style}" data-action="${action}" ${extra}>${label}</button>`;
const state = (tone, message) =>
	`<p class="state ${tone}" role="${tone === "error" ? "alert" : "status"}">${esc(message)}</p>`;
const title = (heading, hint) =>
	`<div><h3 class="content-title">${heading}</h3><p class="sub">${hint}</p></div>`;

function selectField(id, label, help, options) {
	return `<div class="field"><label for="${id}">${label}</label><p id="${id}-hint" class="sub">${help}</p><select id="${id}" aria-describedby="${id}-hint" data-pref="${id}">${options.map((option) => `<option ${prefs[id] === option ? "selected" : ""}>${option}</option>`).join("")}</select></div>`;
}

function settings() {
	return `<section class="section flow" id="settings-section" aria-label="Settings">
    ${title("Workout defaults", "Set the starting units for new workout entries.")}
    <div class="split-fields flow">
      ${selectField("reps", "Default repetition unit", "Used when adding exercises to workouts.", ["Repetitions", "Seconds"])}
      ${selectField("weight", "Default weight unit", "Used when logging weights.", ["lb", "kg"])}
    </div>
    <fieldset class="theme-group field">
      <legend>Appearance</legend><p id="theme-hint" class="sub">System follows your device. Applies when you save.</p>
      <div class="theme-choices" aria-describedby="theme-hint">${["Light", "Dark", "System"].map((value) => `<label class="theme-choice"><input type="radio" id="theme-${value.toLowerCase()}" name="theme" value="${value}" data-pref="theme" ${prefs.theme === value ? "checked" : ""}>${value}</label>`).join("")}</div>
    </fieldset>
  </section>`;
}

function equipment() {
	return `<section class="flow" id="equipment-section" aria-label="Equipment">
    <div class="spread">${title("Gyms", "Use available equipment to filter exercises.")}${button("Add gym", "add", "primary", 'id="add-gym"')}</div>
    ${gymStatus ? state("success", gymStatus) : ""}
    ${
			gyms.length === 0
				? state(
						"neutral",
						"No gyms yet. Add a gym to filter exercises by available equipment.",
					)
				: `<div>${gyms
						.map(
							(gym) => `<article class="gym">
      <div class="titled-row"><div><strong>${esc(gym.name)}</strong> ${defaultGym === gym.id ? '<span class="badge">Default</span>' : ""}<p class="sub">${gym.gear.length} equipment ${gym.gear.length === 1 ? "item" : "items"}</p></div>
      ${button("⋯", `actions:${gym.id}`, "", `id="actions-${gym.id}" aria-label="Actions for ${esc(gym.name)}" aria-expanded="${gymMenu === gym.id}" aria-controls="options-${gym.id}"`)}</div>
      <div class="gym-actions cluster" id="options-${gym.id}" ${gymMenu === gym.id ? "" : "hidden"}>
        ${defaultGym !== gym.id ? button("Set as default", `default:${gym.id}`) : ""}${button("Edit gym", `edit:${gym.id}`)}${button("Delete gym", `delete:${gym.id}`, "danger-link")}
      </div>
    </article>`,
						)
						.join("")}</div>`
		}
  </section>`;
}

function dataPanel() {
	return `<section id="data-section" class="flow data-grid" aria-label="Data">
    <section class="section flow">
      <div><h3 id="export-heading" tabindex="-1" class="content-title">Export data</h3><p class="sub">Download a copy of your OpenFit data.</p></div>
      <div class="field">
        <p id="json-scope" class="sub">Workouts, routines, custom exercises, and gym configurations.</p>
        ${button(exportState?.pending === "JSON" ? "Exporting JSON…" : "Export JSON", "export:JSON", "outlined", `id="export-JSON" aria-describedby="json-scope" ${exportState?.pending ? "disabled" : ""}`)}
      </div>
      <div class="field">
        <p id="csv-scope" class="sub">Workout history in a spreadsheet-friendly format.</p>
        ${button(exportState?.pending === "CSV" ? "Exporting CSV…" : "Export CSV", "export:CSV", "outlined", `id="export-CSV" aria-describedby="csv-scope" ${exportState?.pending ? "disabled" : ""}`)}
      </div>
      ${exportState?.result ? state("success", `${exportState.result} export ready (simulated).`) : ""}
    </section>
    <section class="section flow">
      <div><h3 id="import-heading" tabindex="-1" class="content-title">Import data</h3><p class="sub">Choose an OpenFit JSON file or workout CSV from OpenFit, Strong, or Hevy.</p></div>
      <p class="sub">Import adds records, not replaces them. Unmatched exercises are added as custom exercises. Gym configurations aren’t restored from JSON.</p>
      ${button(importState?.pending ? "Importing…" : "Choose file", "files", "primary", `id="choose-file" aria-expanded="${sampleFiles}" ${importState?.pending ? "disabled" : ""}`)}
      ${sampleFiles ? `<div class="file-samples"><p class="eyebrow">SIMULATED FILE PICKER</p>${button("training.json", "import:json")}${button("strong-workouts.csv", "import:csv")}${button("invalid.csv", "import:invalid")}</div>` : ""}
      ${importState?.pending ? state("neutral", `Importing ${importState.pending}…`) : ""}
      ${importState?.result ? state("success", importState.result) : ""}
      ${importState?.error ? state("error", importState.error) : ""}
    </section>
  </section>`;
}

function rail(directory) {
	return `<nav class="${directory ? "directory" : "rail"}" aria-label="Profile sections">${Object.entries(
		sections,
	)
		.map(([key, label]) =>
			button(
				directory
					? `<span>${label}<span class="sub">${descriptions[key]}</span></span><span aria-hidden="true">›</span>`
					: `${label}${key === "settings" && dirtySettings() ? " •" : ""}`,
				`section:${key}`,
				"",
				`id="section-${key}" ${!directory && section === key ? 'aria-current="true"' : ""}`,
			),
		)
		.join("")}</nav>`;
}

function gymEditor() {
	return `<form id="gym-form" class="flow" novalidate>
    <div class="field"><label for="gym-name">Gym name</label><input id="gym-name" name="gym-name" value="${esc(task.name)}" placeholder="e.g. Home gym" ${task.error === "name" ? 'aria-invalid="true" aria-describedby="name-error"' : ""}>
    ${task.error === "name" ? `<div id="name-error">${state("error", "Enter a gym name.")}</div>` : ""}</div>
    <div class="field"><label for="gear-search">Equipment</label><p id="gear-hint" class="sub">Search the catalog and select what’s available at this gym.</p><input id="gear-search" type="search" placeholder="Search equipment" value="${esc(task.search)}" aria-describedby="gear-hint${task.error === "gear" ? " gear-error" : ""}"></div>
    <div id="available" class="available" aria-label="Available equipment">${availableGear()}</div>
    <div class="flow"><strong>Selected equipment (${task.gear.length})</strong><div class="cluster">${task.gear.length ? task.gear.map((gear) => button(`${gear} <span aria-hidden="true">×</span>`, `remove:${gear}`, "chip", `aria-label="Remove ${gear}"`)).join("") : '<p class="sub">No equipment selected.</p>'}</div></div>
    ${task.error === "gear" ? `<div id="gear-error">${state("error", "Select at least one piece of equipment.")}</div>` : ""}
  </form>`;
}

function availableGear() {
	const matches = catalog.filter(
		(gear) =>
			!task.gear.includes(gear) &&
			gear.toLowerCase().includes(task.search.trim().toLowerCase()),
	);
	return matches.length
		? matches
				.map((gear) =>
					button(`＋ ${gear}`, `gear:${gear}`, "", `aria-label="Add ${gear}"`),
				)
				.join("")
		: '<p class="sub">No matching equipment.</p>';
}

function render(focus, keepScroll = false) {
	const top = keepScroll ? (frame.querySelector(".scroll")?.scrollTop ?? 0) : 0;
	frame.className = `frame layout-${variant}`;
	const directory = !task && variant === "C" && section === "overview";
	const pageTitle =
		task?.kind === "edit"
			? task.gym
				? "Edit gym"
				: "Add gym"
			: task
				? "Delete gym"
				: variant === "C" && !directory
					? sections[section]
					: "Profile";
	const body =
		task?.kind === "edit"
			? gymEditor()
			: task
				? gyms.length === 1
					? state(
							"warning",
							"You can’t delete your only gym. Add another gym first.",
						)
					: `<p>This permanently removes <strong>${esc(task.gym.name)}</strong> and its equipment configuration.</p>${defaultGym === task.gym.id ? `<p class="sub">It is currently your default gym.</p>` : ""}`
				: directory
					? rail(true)
					: variant === "A"
						? settings() + equipment() + dataPanel()
						: { settings, equipment, data: dataPanel }[section]();
	const footer =
		task?.kind === "edit"
			? `${button("Cancel", "back", "", 'id="cancel-task"')}<button type="submit" class="primary" form="gym-form">${task.gym ? "Save gym" : "Add gym"}</button>`
			: task
				? `${button(gyms.length === 1 ? "Back to gyms" : "Cancel", "back", "", 'id="cancel-task"')}${gyms.length === 1 ? "" : button("Delete gym", "commit-delete", "danger")}`
				: variant === "A" || section === "settings"
					? `${button(dirtySettings() ? "Cancel changes" : variant === "C" ? "Back to Profile" : "Close", "cancel-settings", "", 'id="cancel-settings"')}${button("Save settings", "save", "primary", `id="save-settings" ${dirtySettings() ? "" : "disabled"}`)}`
					: variant === "C" && !directory
						? button("Back to Profile", "overview")
						: "";
	const breadcrumb = task
		? "PROFILE / EQUIPMENT"
		: variant === "C" && !directory
			? "PROFILE"
			: "YOUR ACCOUNT";
	const settingsNotice =
		!task && variant === "B" && section !== "settings" && dirtySettings()
			? state(
					"warning",
					"Unsaved changes in Settings. Return there to save or cancel.",
				)
			: "";
	frame.innerHTML = `<header class="dialog-head"><div><p class="eyebrow">${breadcrumb}</p><h2 id="dialog-title" tabindex="-1">${pageTitle}</h2></div>${button("×", "close", "close", 'aria-label="Close Profile" id="close-profile"')}</header>
    <div class="dialog-layout ${task ? "task" : ""}">${!task && variant === "B" ? rail(false) : ""}<div class="scroll flow">${settingsNotice}${body}</div></div>${footer ? `<footer class="dialog-foot">${footer}</footer>` : ""}`;
	frame.querySelector("#close-profile").hidden =
		Boolean(task) || dirtySettings();
	if (top) frame.querySelector(".scroll").scrollTop = top;
	if (focus) frame.querySelector(focus)?.focus({ preventScroll: keepScroll });
	document.querySelector("#variant-label").textContent =
		`${variant} · ${layouts[variant]}`;
}

function refreshData(fallback) {
	if (!modal.open || task || !frame.querySelector("#data-section")) return;
	const active = document.activeElement;
	const selector = active.id
		? `#${CSS.escape(active.id)}`
		: active.dataset.action
			? `[data-action="${active.dataset.action}"]`
			: `#${fallback}`;
	render(selector, true);
}

function applyTheme() {
	const dark =
		previewTheme === "dark" || (previewTheme === "system" && osDark.matches);
	document.documentElement.dataset.theme = dark ? "dark" : "light";
	const toggle = document.querySelector("#preview-theme");
	toggle.textContent = dark ? "Light" : "Dark";
	toggle.setAttribute("aria-pressed", String(dark));
}

function syncUrl() {
	params.set("variant", variant);
	params.set("theme", previewTheme);
	history.replaceState(null, "", `?${params}`);
}

function open() {
	section = variant === "C" ? "overview" : "settings";
	task = null;
	gymMenu = null;
	render();
	modal.showModal();
	frame.querySelector("#dialog-title").focus();
}

function close() {
	if (dirtyGym() || dirtySettings()) return;
	modal.close();
	openProfile.focus();
}

function cycle(direction) {
	const keys = Object.keys(layouts);
	variant =
		keys[(keys.indexOf(variant) + direction + keys.length) % keys.length];
	if (!task)
		section =
			variant === "C"
				? "overview"
				: section === "overview"
					? "settings"
					: section;
	render();
	syncUrl();
}

function leaveGym(fallback) {
	const origin = fallback ?? (task.gym ? `actions-${task.gym.id}` : "add-gym");
	task = null;
	section = "equipment";
	gymMenu = null;
	render();
	frame.querySelector(".scroll").scrollTop = returnScroll;
	frame.querySelector(`#${origin}`)?.focus();
}

frame.addEventListener("input", (event) => {
	const input = event.target;
	if (task?.kind !== "edit" || !frame.contains(input)) return;
	if (input.id === "gear-search") {
		const results = frame.querySelector("#available");
		if (!results) return;
		task.search = input.value;
		results.innerHTML = availableGear();
	}
	if (input.id === "gym-name") task.name = input.value;
});

frame.addEventListener("change", (event) => {
	const key = event.target.dataset.pref;
	if (!key) return;
	prefs[key] = event.target.value;
	const save = frame.querySelector("#save-settings");
	save.disabled = !dirtySettings();
	frame.querySelector("#close-profile").hidden = dirtySettings();
	frame.querySelector("#cancel-settings").textContent = dirtySettings()
		? "Cancel changes"
		: variant === "C"
			? "Back to Profile"
			: "Close";
	const tab = frame.querySelector("#section-settings");
	if (variant === "B" && tab)
		tab.textContent = dirtySettings() ? "Settings •" : "Settings";
});

frame.addEventListener("submit", (event) => {
	event.preventDefault();
	if (!task.name.trim() || !task.gear.length) {
		task.error = !task.name.trim() ? "name" : "gear";
		render(task.error === "name" ? "#gym-name" : "#gear-search", true);
		return;
	}
	const gym = {
		id: task.gym?.id ?? `sample-${++serial}`,
		name: task.name.trim(),
		gear: [...task.gear].sort(),
	};
	gyms = task.gym
		? gyms.map((item) => (item.id === gym.id ? gym : item))
		: [...gyms, gym];
	gymStatus = `${gym.name} ${task.gym ? "updated" : "added"}.`;
	leaveGym(`actions-${gym.id}`);
});

frame.addEventListener("click", (event) => {
	const control = event.target.closest("[data-action]");
	if (!control) return;
	const [action, detail] = control.dataset.action.split(":");
	const gym = gyms.find((item) => item.id === detail);
	switch (action) {
		case "close":
			close();
			break;
		case "cancel-settings":
			prefs = { ...saved };
			if (variant === "C") {
				section = "overview";
				render("#section-settings");
			} else close();
			break;
		case "save":
			saved = { ...prefs };
			previewTheme = saved.theme.toLowerCase();
			applyTheme();
			syncUrl();
			close();
			break;
		case "section":
			section = detail;
			gymMenu = null;
			render(variant === "B" ? `#section-${section}` : "#dialog-title");
			break;
		case "overview": {
			const prior = section;
			section = "overview";
			render(`#section-${prior}`);
			break;
		}
		case "actions":
			gymMenu = gymMenu === detail ? null : detail;
			render(`#actions-${detail}`, true);
			break;
		case "default":
			defaultGym = detail;
			gymMenu = null;
			gymStatus = `${gym.name} is now your default gym.`;
			render(`#actions-${detail}`, true);
			break;
		case "add":
		case "edit":
		case "delete":
			returnScroll = frame.querySelector(".scroll").scrollTop;
			task =
				action === "delete"
					? { kind: "delete", gym }
					: {
							kind: "edit",
							gym,
							name: gym?.name ?? "",
							gear: [...(gym?.gear ?? [])],
							search: "",
						};
			render(action === "delete" ? "#cancel-task" : "#dialog-title");
			break;
		case "back":
			leaveGym();
			break;
		case "commit-delete":
			if (gyms.length < 2) break;
			gymStatus = `${task.gym.name} deleted.`;
			gyms = gyms.filter((item) => item.id !== task.gym.id);
			if (defaultGym === task.gym.id) defaultGym = null;
			leaveGym("add-gym");
			break;
		case "gear":
			task.gear.push(detail);
			task.search = "";
			if (task.error === "gear") task.error = null;
			render("#gear-search", true);
			break;
		case "remove":
			task.gear = task.gear.filter((value) => value !== detail);
			render("#gear-search", true);
			break;
		case "files": {
			sampleFiles = !sampleFiles;
			render(sampleFiles ? ".file-samples button" : "#choose-file", true);
			break;
		}
		case "import": {
			const file = {
				json: "training.json",
				csv: "strong-workouts.csv",
				invalid: "invalid.csv",
			}[detail];
			sampleFiles = false;
			importState = { pending: file };
			render("#import-heading", true);
			setTimeout(() => {
				importState =
					detail === "invalid"
						? {
								error:
									"Couldn’t read invalid.csv. Choose another OpenFit, Strong, or Hevy CSV, or an OpenFit JSON file.",
							}
						: {
								result:
									detail === "json"
										? "Imported 12 sessions, 2 routines, 1 custom exercise created."
										: "Imported 8 sessions, 1 custom exercise created.",
							};
				refreshData("import-heading");
			}, 650);
			break;
		}
		case "export":
			exportState = { pending: detail };
			render("#export-heading", true);
			setTimeout(() => {
				exportState = { result: detail };
				refreshData("export-heading");
			}, 650);
			break;
	}
});

openProfile.addEventListener("click", open);
function dismiss() {
	if (task && !dirtyGym()) leaveGym();
	else if (!task) close();
}
modal.addEventListener("cancel", (event) => {
	event.preventDefault();
	dismiss();
});
modal.addEventListener("click", (event) => {
	if (event.target !== modal) return;
	const report = frame.getBoundingClientRect();
	if (
		event.clientX >= report.left &&
		event.clientX <= report.right &&
		event.clientY >= report.top &&
		event.clientY <= report.bottom
	)
		return;
	dismiss();
});
modal.addEventListener("keydown", (event) => {
	if (event.key === "Escape") {
		event.preventDefault();
		dismiss();
		return;
	}
	if (
		!["ArrowLeft", "ArrowRight"].includes(event.key) ||
		event.target.closest("input, select, textarea, [contenteditable]")
	)
		return;
	event.preventDefault();
	cycle(event.key === "ArrowLeft" ? -1 : 1);
});
document.querySelector("#previous").addEventListener("click", () => cycle(-1));
document.querySelector("#next").addEventListener("click", () => cycle(1));
document.querySelector("#preview-theme").addEventListener("click", () => {
	previewTheme =
		document.documentElement.dataset.theme === "dark" ? "light" : "dark";
	applyTheme();
	syncUrl();
});
osDark.addEventListener("change", applyTheme);
applyTheme();
open();
