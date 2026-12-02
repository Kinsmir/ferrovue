# Run each compiler variant over each project and compare with the committed generated files.
import json, os, subprocess, sys, time, tempfile
R = "/home/user/ferrovue"
projects = sys.argv[1:]
def committed(p):
    cfg = json.load(open(os.path.join(p, "ferrovue.config.json")))
    return os.path.join(p, cfg["out"])
for p in projects:
    p = os.path.join(R, p); want = committed(p)
    row = [os.path.relpath(p, R)]
    for name, cmd in [("node", ["node", "/tmp/poc/ferrovue-build.mjs"]), ("bun", ["/tmp/poc/ferrovue-build-bun"]), ("quickjs", [R + "/poc/quickjs/target/release/ferrovue-quickjs-poc"])]:
        out = tempfile.mkdtemp()
        t = time.time(); r = subprocess.run(cmd + [p, out], capture_output=True, text=True); dt = time.time() - t
        if name == "quickjs":
            res = json.load(open(os.path.join(out, "result.json")))
            files = res.get("files", {}) if res["ok"] else None
            if not res["ok"]: print(res["error"][:400])
        else:
            files = {f: open(os.path.join(out, f)).read() for f in os.listdir(out)} if r.returncode == 0 else None
            if r.returncode: print(r.stderr[:400])
        if files is None: row.append(f"{name}: FAIL"); continue
        bad = [f for f, t in files.items() if not os.path.exists(os.path.join(want, f)) or open(os.path.join(want, f)).read() != t]
        row.append(f"{name}: {dt*1000:.0f} ms, {len(files)} files, {'identical' if not bad else 'DIFF ' + ','.join(bad[:3])}")
    print(" | ".join(row))
