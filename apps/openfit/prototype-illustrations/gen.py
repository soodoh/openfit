"""PROTOTYPE (issue #167), throwaway. Usage: python3 gen.py jobs.json outdir
Job: {id, model, prompt, refs?:[png paths], aspect?}. Skips jobs whose output exists. Logs cost to costs.jsonl."""
import base64, concurrent.futures as cf, json, os, pathlib, sys, time, urllib.request
base=os.environ["GOOGLE_GEMINI_BASE_URL"].rstrip("/"); key=os.environ["GEMINI_API_KEY"]
jobs=json.load(open(sys.argv[1])); out=pathlib.Path(sys.argv[2]); out.mkdir(exist_ok=True,parents=True)
STOP=[]
def run(j):
    if STOP: return j['id'],'skipped after credit refusal',0
    dst=out/(j["id"]+".png")
    if dst.exists(): return j["id"],"cached",0
    content=[{"type":"text","text":j["prompt"]}]
    for r in j.get("refs",[]):
        content.append({"type":"image_url","image_url":{"url":"data:image/png;base64,"+base64.b64encode(open(r,"rb").read()).decode()}})
    body={"model":j["model"],"messages":[{"role":"user","content":content}],"modalities":["image","text"],"image_config":{"aspect_ratio":j.get("aspect","16:9")}}
    req=urllib.request.Request(base+"/v1/chat/completions",json.dumps(body).encode(),{"Authorization":"Bearer "+key,"Content-Type":"application/json"})
    t=time.time()
    try: d=json.load(urllib.request.urlopen(req,timeout=280))
    except Exception as e:
        msg=e.read().decode()[:300] if hasattr(e,"read") else ""
        if getattr(e,"code",0) in (402,503): STOP.append(1)
        return j["id"],"ERR "+str(e)+" "+msg,0
    u=d.get("usage",{}); imgs=d["choices"][0]["message"].get("images") or []
    with open(out/"costs.jsonl","a") as f: f.write(json.dumps({"id":j["id"],"model":j["model"],"usage":u,"s":round(time.time()-t)})+"\n")
    if not imgs: return j["id"],"NOIMG "+json.dumps(d)[:400],u.get("cost",0)
    dst.write_bytes(base64.b64decode(imgs[0]["image_url"]["url"].split(",",1)[1]))
    return j["id"],f"ok {round(time.time()-t)}s",u.get("cost",0)
tot=0
with cf.ThreadPoolExecutor(2) as ex:
    for i,s,c in ex.map(run,jobs): print(i,s,c); tot+=c or 0
print("total cost",tot)
