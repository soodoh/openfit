"""PROTOTYPE (issue #167). Writes stage1.json / stage2.json for gen.py. Stage 2 edits a stage-1 or pilot frame."""
import json,re
src=open("pilot.py").read(); ns={}; exec(src.split("json.dump")[0],ns); S,fr=ns["S"],ns["fr"]
M="openrouter/openai/gpt-5.4-image-2"
hl=lambda p,s:f"MUSCLE HIGHLIGHT: primary muscles ({p}) are solid vivid violet (#7C5CE6); secondary muscles ({s}) are pale violet (#B9A5F5). Every other body part keeps the neutral body colour. Nothing else is violet. "
SQ=hl("quadriceps AND glutes, both the same vivid violet","hamstrings and lower back")
CU=hl("biceps of both arms","forearms")
PD=hl("latissimus dorsi, both sides of the back","biceps and the mid-back between the shoulder blades")
X={
"curl-1":("STANDING DUMBBELL BICEPS CURL, start position: standing upright, three-quarter front view, a dumbbell in each hand, both arms hanging fully extended at the sides, palms facing forward.",CU),
"pulldown-1":("CABLE LAT PULLDOWN, start position, three-quarter REAR view so the back is visible: seated on the machine seat with thighs under the pad, both arms fully extended overhead, hands gripping a wide bar that hangs from ONE cable running straight up to a pulley on a simple machine frame. The compact machine frame fits in the central square.",PD),
"plank-1":("FOREARM PLANK, a static hold, side view: body in one straight line from head to heels, forearms and toes on the ground, elbows under the shoulders. The body spans almost the full width of the central square.",hl("abdominals and obliques","front shoulders and glutes")),
"run-1":("TREADMILL RUNNING, side view: mid-stride on a simple motorised treadmill, one knee driving forward, the other leg extended behind, arms bent at the elbows.",hl("quadriceps and hamstrings","calves and glutes")),
"stretch-1":("SEATED FORWARD-FOLD HAMSTRING STRETCH, a static hold, side view: sitting on the ground with both legs straight out in front, hinging forward from the hips with a long back, hands reaching to the feet.",hl("hamstrings, along the underside of the thighs","calves and lower back")),
}
lock="Image 1 is the STYLE REFERENCE. Match its figure proportions, faceless head, line weight, palette, shading and equipment rendering exactly, but draw a different exercise. "
edit="Edit image 1. Keep the same camera, figure scale, position on the canvas, style, palette, equipment and background. Change ONLY the pose: "
s1=[];s2=[]
for s in S:
    p=f"raw/pilot/squat-{s}-gpt.png"
    for k,(d,h) in X.items():
        s1.append(dict(id=f"{s}-{k}",model=M,refs=[p],prompt=lock+"Exercise illustration of a "+d+" "+S[s]+" "+h+fr))
    s1.append(dict(id=f"{s}-squat-2",model=M,refs=[p],prompt="Edit image 1. Keep everything identical except the muscle colours. "+SQ+fr))
    s1.append(dict(id=f"{s}-squat-1",model=M,refs=[p],prompt=edit+"the figure now stands fully upright at the top of the barbell back squat, knees and hips straight, the bar still across the upper back and both hands gripping it. Feet stay in the same place. "+SQ+fr))
    s2.append(dict(id=f"{s}-curl-2",model=M,refs=[f"raw/full/{s}-curl-1.png"],prompt=edit+"both elbows are fully bent, dumbbells raised to shoulder height, palms facing the shoulders, upper arms still vertical at the sides. "+CU+fr))
    s2.append(dict(id=f"{s}-pulldown-2",model=M,refs=[f"raw/full/{s}-pulldown-1.png"],prompt=edit+"the bar is pulled down to the upper chest, elbows bent and driven down beside the ribs, torso leaning back slightly. The cable is correspondingly longer and stays attached to the bar and the pulley. "+PD+fr))
json.dump(s1,open("stage1.json","w"));json.dump(s2,open("stage2.json","w"));print(len(s1),len(s2))
