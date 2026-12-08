#!/usr/bin/env python3
"""Rebuild index.html (the apps hub) from the App Store's own listing of the seller's apps.

    python3 tools/build-hub.py            # fetches the live list, writes ../index.html

Names, prices, icons and screenshots are baked in from the store at build time, and the page asks the store
again on load, so a price change or a newly approved app shows up without a rebuild. Our own part is CATALOG:
which section an app sits in, its short line, and the apps that are not approved yet.
"""
import html, json, os, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARTIST = 1877593599
HIDE = {6761881503}   # WarBook stays off Skillecta pages (Emilia 2026-11-16)

# id: (slug or None, section, line)
CATALOG = {
    6840844504: ("naughty-list", "holiday", "Confess in secret. Santa snitches on one of you."),
    6840918136: ("dinner-bingo", "holiday", "Uncle brings up politics? That's a square."),
    6840918029: ("white-elephant", "holiday", "Steals, frozen gifts, zero arguments."),
    6842142615: ("elf-spy-cam", "holiday", "Your elf, caught on camera at 2 AM."),
    6840917893: ("santa-calls", "holiday", "A warm, funny voicemail from Santa."),
    6840832458: ("hot-take-party", "party", "Say it. Defend it. Get outvoted."),
    6842124602: ("copycat-party", "party", "Dance, freeze, sing. The camera is the judge."),
    6842143091: ("last-call", "party", "Drinking games for adults. Sips, never shots."),
    6840846673: ("pillow-talk", "party", "How in sync are you two, really?"),
    6843474141: ("kitten-box", "family", "Kittens are falling. You have the box."),
    6842143307: ("chore-piggy", "family", "Chore stickers and allowance jars for kids."),
    6840839600: ("afterparty-cam", "everyday", "Shoot all night. Photos develop next morning."),
    6840836522: ("still-kicking", "everyday", "One tap a day for people who live alone."),
    6843109483: ("steeldrawer", "everyday", "A dated log of what happened, kept on your phone."),
    6843109437: ("paper-trail", "everyday", "Log every handoff, with the time and place."),
    6843849173: ("proof-of-stuff", "everyday", "A home inventory for the day you need a claim."),
    6761286383: (None, "platform", "Learning games kids actually ask to play."),
    6760278241: (None, "platform", "Anonymous thoughts. Find out it's not just you."),
    6762166270: (None, "platform", "Order a finished film or ad from your phone."),
    6761443625: (None, "platform", "Proof that you made it, and when."),
    6761924982: (None, "platform", "The business side of being an artist."),
    6760856049: (None, "platform", "Drop a song. The crowd votes. One wins."),
    6759236679: (None, "platform", "Songs, films and the world of Emilia C."),
}
# Not approved yet: name + local icon until the store has them.
SOON = {
    6840917893: "Beep, It's Santa",
    6843109437: "Stamp & File",
    6843849173: "Proof of Stuff",
}
EXTRA_SOON = [  # no store id on file yet
    {"id": 0, "slug": "copycat-band", "sec": "family", "name": "Copycat Band", "line": "A cartoon cat band that copies your kid."},
]
SECTIONS = [("holiday", "Holidays"), ("party", "Party & date night"), ("family", "Family & kids"),
            ("everyday", "Camera & everyday"), ("platform", "Our platforms")]
# App Store id -> Google Play package. Each one is checked against Google Play at build time; a package
# that does not answer is left off the page, so a link never points at a missing listing.
PLAY = {
    6840918029: "com.skillecta.whiteelephant", 6840917893: "com.skillecta.santaroast",
    6842124602: "com.skillecta.copycatparty", 6840839600: "com.skillecta.afterpartycam",
    6840836522: "com.skillecta.stillkicking", 6843109483: "com.skillecta.sealed",
    6843109437: "com.skillecta.papertrail",
    6761286383: "app.xpkids.learn", 6760278241: "com.emiliacarpinisan.justme", 6762166270: "ai.visionpod.app",
    6761443625: "com.realstamp.app", 6761924982: "ai.artistpod.app", 6760856049: "com.artistpod.theone",
    6759236679: "ai.emiliac.app",
}
PLAY_URL = "https://play.google.com/store/apps/details?id="


def on_play(pkg):
    req = urllib.request.Request(PLAY_URL + pkg + "&hl=en_US&gl=US", headers={"User-Agent": "Mozilla/5.0"})
    try:
        return urllib.request.urlopen(req, timeout=30).status == 200
    except Exception:
        return False


def fetch():
    u = f"https://itunes.apple.com/lookup?id={ARTIST}&entity=software&country=us&limit=200"
    return [r for r in json.load(urllib.request.urlopen(u, timeout=60))["results"] if r.get("wrapperType") == "software"]


def short(name):
    return name.split(":")[0].split(" - ")[0].strip()


def main():
    live = {r["trackId"]: r for r in fetch() if r["trackId"] not in HIDE}
    apps, missing = [], [i for i in live if i not in CATALOG]
    for i, (slug, sec, line) in CATALOG.items():
        r = live.get(i)
        has_get = bool(slug) and os.path.isdir(os.path.join(ROOT, slug, "get"))
        pkg = PLAY.get(i)
        if pkg and not on_play(pkg):
            print("NOT ON GOOGLE PLAY (link left off):", pkg); pkg = None
        a = {"id": i, "slug": slug, "sec": sec, "line": line, "get": has_get, "live": bool(r),
             "play": PLAY_URL + pkg if pkg else ""}
        if r:
            shots = r.get("screenshotUrls") or r.get("ipadScreenshotUrls") or []
            a.update(name=short(r["trackName"]), full=r["trackName"], price=r["formattedPrice"],
                     icon=r["artworkUrl512"].replace("512x512bb", "256x256bb"),
                     shot=shots[0].replace("320x480bb", "300x650bb") if shots else "", url=r["trackViewUrl"].split("?")[0])
        else:
            a.update(name=SOON.get(i, slug), full=SOON.get(i, slug), price="", icon=f"icons/{slug}.png", shot="", url="")
        apps.append(a)
    for e in EXTRA_SOON:
        apps.append(dict(e, full=e["name"], price="", icon=f"icons/{e['slug']}.png", shot="", url="", get=False, live=False, play=""))
    n_live = sum(a["live"] for a in apps)
    tpl = open(os.path.join(ROOT, "tools", "hub-template.html")).read()
    out = (tpl.replace("/*APPS*/[]", json.dumps(apps, ensure_ascii=False))
              .replace("/*SECTIONS*/[]", json.dumps(SECTIONS))
              .replace("/*HIDE*/[]", json.dumps(sorted(HIDE)))
              .replace("__ARTIST__", str(ARTIST)).replace("__NLIVE__", str(n_live))
              .replace("__NPLAY__", str(sum(bool(a["play"]) for a in apps))))
    open(os.path.join(ROOT, "index.html"), "w").write(out)
    print(f"index.html written: {len(apps)} apps, {n_live} on the App Store, {sum(bool(a['play']) for a in apps)} on Google Play")
    if missing: print("NOT IN CATALOG (add a section + line):", [(i, live[i]["trackName"]) for i in missing])


if __name__ == "__main__":
    main()
