/** One entry of `illustrations/poses.json`. */
export type Pose = {
	catalogKey: string;
	name: string;
	/** Exercises with a lower number are illustrated first. */
	illustrationPriority: number;
	camera: string;
	equipment: string;
	start: string;
	/** `null` for holds, stretches and steady cardio, which have one image. */
	end: string | null;
	/** Something the image model gets wrong, or "". */
	note: string;
	/** Shrinks the start image to leave room for a taller end pose. */
	startScale?: number;
};

/** Raise this with any change to the wording below; the records store it. */
export const PROMPT_VERSION = 7;

const COLOUR =
	"COLOUR: the whole body is lavender-grey. No muscle is highlighted, and nothing in the picture is violet or purple.";
const CABLES =
	"Cables and ropes are clearly visible, a little thicker than in real life, in mid lavender-grey (#857A99). Both ends of every cable are attached to something. No extra cable runs up along a column, and every column is closed at the top.";
const STYLE =
	"STYLE: bold flat vector illustration, exactly as in the reference: a faceless, hairless, gender-neutral mannequin made of a FEW large smooth shapes, with no outlines. Body in flat lavender-grey (#A79DB8) with one slightly darker flat tone (#857A99) only where body parts overlap. Do NOT draw muscle fibres, striations, or more muscle separation lines than the reference has; arms, legs and back are plain smooth shapes. The body is smooth like a shop mannequin, without anatomical detail at the crotch or buttocks. Plain shoes in the body colour. Equipment in flat slate (#6B6080) with light edges. There is no dark line around the figure, the shoes or the equipment: their flat shapes meet the green background directly. No gradients, texture, glow or shine.";
const FRAMING =
	"FRAMING: 16:9 landscape canvas. The whole figure and all equipment are visible, centred, with clear empty margin on all four sides; nothing touches the edge.";
const BACKGROUND =
	"BACKGROUND: one perfectly uniform pure green (#00FF00) everywhere, also between limbs and under the feet. No floor, no ground line, no shadow, no text, no logo, no border, and no green on the figure or equipment.";

/**
 * The prompt for the start image, drawn from the style reference, or the end
 * image, an edit of the start image. A `correction` says what was wrong with the
 * last attempt.
 */
export function buildPrompt(
	pose: Pose,
	slide: 1 | 2,
	correction?: string,
): string {
	const name = pose.name.toUpperCase();
	if (slide === 2 && !pose.end) {
		throw new Error(`${pose.catalogKey} has no end pose`);
	}
	return [
		slide === 1
			? `Image 1 is the STYLE REFERENCE only. Match its figure proportions, faceless head, flat shading, palette and equipment rendering, but draw a different picture: ${name}, ${pose.camera}. POSE: ${pose.start}.`
			: `Edit image 1, which shows the start of a ${name}. Keep the same camera, figure size, style, colours, equipment and background, and keep whatever does not move in exactly the same place. Change ONLY the pose. NEW POSE: ${pose.end}.`,
		`EQUIPMENT: ${pose.equipment}, and nothing else. The figure has exactly two arms and two legs, with natural joints.`,
		pose.note,
		pose.equipment.includes("cable") ? CABLES : "",
		COLOUR,
		STYLE,
		FRAMING,
		BACKGROUND,
		correction
			? `IMPORTANT, the last attempt got this wrong: ${correction}`
			: "",
	]
		.filter(Boolean)
		.join(" ");
}
