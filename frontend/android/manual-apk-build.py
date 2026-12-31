#!/usr/bin/env python3
"""Manual Capacitor APK assembly (Gradle daemon cannot run in this sandbox:
Java cross-process loopback is broken). Resolves Maven deps via curl,
compiles resources with aapt2, Java with javac 21, dexes with d8,
signs with the debug keystore when no release key.properties exists."""
import os, re, shutil, subprocess, sys, zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path.home() / "workspace/fixhub-isabela"
FRONT = ROOT / "frontend"
ANDROID = FRONT / "android"
SDK = Path.home() / "workspace/android-sdk"
BT = SDK / "build-tools/36.0.0"
JDK = Path.home() / "workspace/tools/jdk-21.0.13.1+2"
WORK = Path.home() / "workspace/.fixhub-apk-build"
CACHE = Path.home() / "workspace/android-downloads/maven-cache"
REPOS = ["https://dl.google.com/dl/android/maven2", "https://repo1.maven.org/maven2"]
NS = {"m": "http://maven.apache.org/POM/4.0.0"}
ANDROID_NS = "http://schemas.android.com/apk/res/android"
TOOLS_NS = "http://schemas.android.com/tools"

DIRECT = [
    "androidx.appcompat:appcompat:1.7.1",
    "androidx.coordinatorlayout:coordinatorlayout:1.3.0",
    "androidx.core:core-splashscreen:1.2.0",
    "androidx.core:core:1.17.0",
    "androidx.activity:activity:1.11.0",
    "androidx.fragment:fragment:1.8.9",
    "androidx.webkit:webkit:1.14.0",
    "androidx.browser:browser:1.9.0",
    "androidx.exifinterface:exifinterface:1.4.1",
    "com.google.android.material:material:1.13.0",
    "com.google.firebase:firebase-messaging:25.0.1",
    "org.apache.cordova:framework:14.0.1",
]

def fetch(url, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        return True
    r = subprocess.run(["curl", "-sfL", "--max-time", "180", "-o", str(dest), url])
    return r.returncode == 0 and dest.exists() and dest.stat().st_size > 0

def artifact_path(g, a, v, ext):
    return f"{g.replace('.', '/')}/{a}/{v}/{a}-{v}.{ext}"

def download(g, a, v, ext):
    rel = artifact_path(g, a, v, ext)
    dest = CACHE / rel
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    for repo in REPOS:
        if fetch(f"{repo}/{rel}", dest):
            return dest
    return None

def text(el, tag):
    c = el.find(f"m:{tag}", NS)
    return c.text.strip() if c is not None and c.text else None

pom_cache = {}
def load_pom(g, a, v):
    key = (g, a, v)
    if key in pom_cache:
        return pom_cache[key]
    f = download(g, a, v, "pom")
    if not f:
        raise SystemExit(f"POM not found: {g}:{a}:{v}")
    root = ET.parse(f).getroot()
    props = {"project.version": v, "pom.version": v, "project.groupId": g,
             "project.artifactId": a}
    pel = root.find("m:properties", NS)
    if pel is not None:
        for c in pel:
            props[c.tag.split('}')[1]] = (c.text or "").strip()
    parent = root.find("m:parent", NS)
    parent_managed, parent_props = {}, {}
    if parent is not None:
        pg, pa, pv = text(parent, "groupId"), text(parent, "artifactId"), text(parent, "version")
        pp = load_pom(pg, pa, pv)
        parent_managed, parent_props = pp["managed"], pp["props"]
    merged_props = {**parent_props, **props}
    def subst(s):
        if s is None:
            return None
        for _ in range(5):
            m = re.search(r"\$\{([^}]+)\}", s)
            if not m:
                break
            s = s.replace(m.group(0), merged_props.get(m.group(1), m.group(0)))
        return s
    managed = dict(parent_managed)
    dm = root.find("m:dependencyManagement/m:dependencies", NS)
    if dm is not None:
        for d in dm.findall("m:dependency", NS):
            dg, da = subst(text(d, "groupId")), subst(text(d, "artifactId"))
            dv, scope, typ = subst(text(d, "version")), text(d, "scope"), text(d, "type")
            if scope == "import" and typ == "pom" and dv:
                bom = load_pom(dg, da, dv)
                for k, val in bom["managed"].items():
                    managed.setdefault(k, val)
            elif dv:
                managed[(dg, da)] = dv
    deps = []
    dl = root.find("m:dependencies", NS)
    if dl is not None:
        for d in dl.findall("m:dependency", NS):
            scope = text(d, "scope") or "compile"
            if scope in ("test", "provided", "system") or text(d, "optional") == "true":
                continue
            dg, da = subst(text(d, "groupId")), subst(text(d, "artifactId"))
            dv = subst(text(d, "version")) or managed.get((dg, da))
            typ = text(d, "type") or "jar"
            if dv and "${" not in dv:
                deps.append((dg, da, dv, typ))
    result = {"packaging": text(root, "packaging") or "jar", "deps": deps,
              "managed": managed, "props": merged_props}
    pom_cache[key] = result
    return result

def vkey(v):
    parts = re.split(r"[.\-]", v)
    return tuple((0, int(p)) if p.isdigit() else (1, p) for p in parts)

def resolve():
    seen, queue = {}, list(DIRECT)
    while queue:
        coord = queue.pop(0)
        g, a, v = coord.split(":")
        if (g, a) in seen and vkey(seen[(g, a)]) >= vkey(v):
            continue
        seen[(g, a)] = v
        pom = load_pom(g, a, v)
        for dg, da, dv, typ in pom["deps"]:
            dv = re.sub(r"[\[\]()]", "", dv).split(",")[0]
            if (dg, da) not in seen or vkey(dv) > vkey(seen[(dg, da)]):
                queue.append(f"{dg}:{da}:{dv}")
    return seen

def run(cmd, **kw):
    print("+", " ".join(str(c) for c in cmd)[:220])
    env = {**os.environ, "JAVA_HOME": str(JDK), "PATH": str(JDK / "bin") + ":" + os.environ["PATH"]}
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True, env=env, **kw)
    if r.returncode != 0:
        print(r.stdout[-4000:]); print(r.stderr[-4000:])
        raise SystemExit(f"failed: {cmd[0]} rc={r.returncode}")
    return r

def main():
    if WORK.exists():
        shutil.rmtree(WORK)
    WORK.mkdir(parents=True)
    deps = resolve()
    print(f"resolved {len(deps)} artifacts")
    aars, jars = [], []
    for (g, a), v in sorted(deps.items()):
        pom = load_pom(g, a, v)
        ext = "aar" if pom["packaging"] == "aar" else "jar"
        f = download(g, a, v, ext)
        if not f:
            # some artifacts publish aar with jar packaging in pom; try aar
            f = download(g, a, v, "aar")
            ext = "aar"
        if not f:
            raise SystemExit(f"artifact not found {g}:{a}:{v}")
        (aars if ext == "aar" else jars).append(f)
    # Kotlin multiplatform: POMs list both -jvm and -android variants; Gradle
    # module metadata would pick only the android one. Drop -jvm duplicates.
    names = {f.stem for f in aars}
    jars = [j for j in jars if not (j.stem.replace("-jvm-", "-android-") in names
            )]
    print(f"{len(aars)} aars, {len(jars)} jars")

    # extract AARs
    lib_dirs = []
    for aar in aars:
        d = WORK / "libs" / aar.stem
        d.mkdir(parents=True)
        with zipfile.ZipFile(aar) as z:
            z.extractall(d)
        lib_dirs.append(d)

    # resource dirs + packages
    res_dirs, packages = [], []
    app_res = ANDROID / "app/src/main/res"
    res_dirs.append(app_res)
    cap_dirs = [ROOT / "node_modules/@capacitor/android/capacitor/src/main"] + \
               [ROOT / f"node_modules/@capacitor/{p}/android/src/main"
                for p in ["app", "browser", "camera", "network", "preferences",
                          "push-notifications", "share"]]
    for d in cap_dirs:
        if (d / "res").exists():
            res_dirs.append(d / "res")
    manifests = [d / "AndroidManifest.xml" for d in cap_dirs if (d / "AndroidManifest.xml").exists()]
    for d in lib_dirs:
        if (d / "res").exists() and any((d / "res").iterdir()):
            res_dirs.append(d / "res")
        mf = d / "AndroidManifest.xml"
        if mf.exists():
            manifests.append(mf)
            pkg = ET.parse(mf).getroot().get("package")
            if pkg:
                packages.append(pkg)
    packages += ["com.getcapacitor.android", "com.capacitorjs.plugins.app",
                 "com.capacitorjs.plugins.browser", "com.capacitorjs.plugins.camera",
                 "com.capacitorjs.plugins.network", "com.capacitorjs.plugins.preferences",
                 "com.capacitorjs.plugins.pushnotifications", "com.capacitorjs.plugins.share"]
    packages = sorted(set(packages))

    # merged manifest
    ET.register_namespace("android", ANDROID_NS)
    ET.register_namespace("tools", TOOLS_NS)
    app_mf = ET.parse(ANDROID / "app/src/main/AndroidManifest.xml")
    root = app_mf.getroot()
    root.set("package", "com.fixhub.app")
    root.set(f"{{{ANDROID_NS}}}versionCode", "15")  # keep in sync with app/build.gradle
    root.set(f"{{{ANDROID_NS}}}versionName", "1.2.3")
    uses_sdk = ET.SubElement(root, "uses-sdk")
    uses_sdk.set(f"{{{ANDROID_NS}}}minSdkVersion", "24")
    uses_sdk.set(f"{{{ANDROID_NS}}}targetSdkVersion", "36")
    application = root.find("application")
    perms = {p.get(f"{{{ANDROID_NS}}}name") for p in root.findall("uses-permission")}
    # Seed with the app's own components and MERGE children of duplicates
    # instead of dropping them. Dropping duplicates lost every
    # androidx.startup initializer after the first (EmojiCompat won, so
    # ProcessLifecycleInitializer/ProfileInstaller meta-data vanished and
    # the app crashed: "ProcessLifecycleInitializer cannot be initialized
    # lazily"). Gradle's manifest merger merges meta-data children the
    # same way; tools:node="merge" in the app manifest declares that.
    def strip_tools(el):
        for k in [k for k in el.attrib if k.startswith(f"{{{TOOLS_NS}}}")]:
            del el.attrib[k]
        for c in el:
            strip_tools(c)
    strip_tools(root)
    existing = {}
    for comp in application:
        ctag = comp.tag.rsplit('}', 1)[-1]
        existing[(ctag, comp.get(f"{{{ANDROID_NS}}}name") or "")] = comp
    for mf in manifests:
        try:
            lr = ET.parse(mf).getroot()
        except ET.ParseError:
            continue
        for child in lr:
            tag = child.tag.rsplit('}',1)[-1]
            if tag == "uses-permission":
                name = child.get(f"{{{ANDROID_NS}}}name")
                if name and name not in perms and "${" not in name:
                    perms.add(name)
                    root.append(child)
            elif tag == "uses-feature":
                root.append(child)
            elif tag == "application":
                for comp in child:
                    # Never honor tools:node="remove" stripping here: it
                    # would silently delete initializers the app needs.
                    if comp.get(f"{{{TOOLS_NS}}}node") == "remove":
                        continue
                    strip_tools(comp)
                    ctag = comp.tag.rsplit('}',1)[-1]
                    name = comp.get(f"{{{ANDROID_NS}}}name") or ""
                    key = (ctag, name)
                    if key in existing:
                        # Merge children (meta-data etc.) not already present.
                        target = existing[key]
                        have = {(c.tag.rsplit('}',1)[-1],
                                 c.get(f"{{{ANDROID_NS}}}name") or "")
                                for c in target}
                        for sub in list(comp):
                            skey = (sub.tag.rsplit('}',1)[-1],
                                    sub.get(f"{{{ANDROID_NS}}}name") or "")
                            if skey not in have:
                                have.add(skey)
                                target.append(sub)
                        continue
                    existing[key] = comp
                    application.append(comp)
    merged = WORK / "AndroidManifest.xml"
    xml = ET.tostring(root, encoding="unicode")
    xml = xml.replace("${applicationId}", "com.fixhub.app")
    merged.write_text('<?xml version="1.0" encoding="utf-8"?>\n' + xml)

    # assets
    assets = WORK / "assets"
    shutil.copytree(ANDROID / "app/src/main/assets", assets)
    for d in cap_dirs + lib_dirs:
        ad = d / "assets"
        if ad.exists():
            for f in ad.rglob("*"):
                if f.is_file():
                    dest = assets / f.relative_to(ad)
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    if not dest.exists():
                        shutil.copy(f, dest)

    # aapt2 compile + link
    flat = WORK / "flat"; flat.mkdir()
    for i, rd in enumerate(res_dirs):
        out = flat / f"res{i}.zip"
        run([BT / "aapt2", "compile", "--dir", rd, "-o", out])
    gen = WORK / "gen"; gen.mkdir()
    unsigned = WORK / "unsigned.apk"
    cmd = [BT / "aapt2", "link", "-o", unsigned,
           "-I", SDK / "platforms/android-36/android.jar",
           "--manifest", merged, "-A", assets,
           "--java", gen, "--extra-packages", ":".join(packages),
           "--min-sdk-version", "24", "--target-sdk-version", "36",
           "--version-code", "15", "--version-name", "1.2.3",
           "--auto-add-overlay"]
    zips = sorted(flat.glob('*.zip'), key=lambda p: int(p.stem[3:]))
    for z in zips[1:]:
        cmd += ['-R', z]
    cmd += zips[:1]  # app res last = overlay wins
    run(cmd)

    # javac
    sources = []
    for d in cap_dirs:
        sources += list((d / "java").rglob("*.java"))
    sources += list((ANDROID / "app/src/main/java").rglob("*.java"))
    sources += list(gen.rglob("*.java"))
    classpath = [SDK / "platforms/android-36/android.jar"] + jars + \
                [d / "classes.jar" for d in lib_dirs if (d / "classes.jar").exists()]
    for d in lib_dirs:
        classpath += list((d / "libs").glob("*.jar")) if (d / "libs").exists() else []
    classes = WORK / "classes"; classes.mkdir()
    src_list = WORK / "sources.txt"
    src_list.write_text("\n".join(str(s) for s in sources))
    run([JDK / "bin/javac", "-source", "21", "-target", "21", "-nowarn",
         "-cp", ":".join(str(c) for c in classpath), "-d", classes, f"@{src_list}"])

    # dex
    classes_jar = WORK / "app-classes.jar"
    with zipfile.ZipFile(classes_jar, "w") as z:
        for f in classes.rglob("*"):
            if f.is_file():
                z.write(f, f.relative_to(classes))
    dex_inputs = [classes_jar] + jars + \
                 [d / "classes.jar" for d in lib_dirs if (d / "classes.jar").exists()]
    for d in lib_dirs:
        dex_inputs += list((d / "libs").glob("*.jar")) if (d / "libs").exists() else []
    dex_out = WORK / "dex"; dex_out.mkdir()
    run([BT / "d8", "--release", "--min-api", "24", "--lib",
         SDK / "platforms/android-36/android.jar", "--output", dex_out] + dex_inputs)

    # package dex + native libs into apk, align, sign
    with zipfile.ZipFile(unsigned, "a", zipfile.ZIP_DEFLATED) as z:
        for dex in sorted(dex_out.glob("*.dex")):
            z.write(dex, dex.name)
        for d in lib_dirs:
            jni = d / "jni"
            if jni.exists():
                for so in jni.rglob("*.so"):
                    z.write(so, f"lib/{so.relative_to(jni)}")
    aligned = WORK / "aligned.apk"
    run([BT / "zipalign", "-f", "-p", "4", unsigned, aligned])
    out_apk = ROOT / "backend/public/downloads/fixhub-release.apk"
    keystore = Path.home() / ".android/debug.keystore"
    run([BT / "apksigner", "sign", "--ks", keystore, "--ks-pass", "pass:android",
         "--key-pass", "pass:android", "--out", out_apk, aligned])
    run([BT / "apksigner", "verify", "--print-certs", out_apk])
    print("APK:", out_apk, out_apk.stat().st_size)

if __name__ == "__main__":
    main()
