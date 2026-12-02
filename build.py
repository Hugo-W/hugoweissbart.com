#!/usr/bin/env python3
"""Build hugoweissbart.com: content/ + src/ + static/ -> public/

    python build.py            build once
    python build.py serve      build, serve on :8000, rebuild on change

Content is Markdown with a YAML front-matter block. Each section has a small
render function below; there is no plugin system, no theme, no config file.
Needs: markdown, pyyaml (see requirements.txt).
"""
import hashlib
import html
import json
import re
import shutil
import sys
import time
from datetime import date
from pathlib import Path

import markdown
import yaml

ROOT = Path(__file__).resolve().parent
CONTENT, SRC, STATIC, OUT = ROOT / "content", ROOT / "src", ROOT / "static", ROOT / "public"
SITE = "https://hugoweissbart.com"
ME = "Hugo Weissbart"
NAV = [("publications", "/publication/"), ("talks", "/talk/"), ("tutorials", "/tutorials/"),
       ("misc", "/misc/"), ("about", "/about/")]  # /lab/ is deliberately unlisted
KATEX = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist"
KATEX_HEAD = f'<link rel="stylesheet" href="{KATEX}/katex.min.css">'
KATEX_JS = (f'<script defer src="{KATEX}/katex.min.js"></script>'
            f'<script defer src="{KATEX}/contrib/auto-render.min.js"></script>'
            '<script defer src="/js/math.js"></script>')

esc = html.escape
pages = []  # urls written, for the sitemap


# ── reading ────────────────────────────────────────────────────────────────
def load(path):
    """Return (meta, body) from a Markdown file with YAML front matter."""
    text = path.read_text(encoding="utf-8")
    m = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n?(.*)$", text, re.S)
    if not m:
        return {}, text
    return yaml.safe_load(m.group(1)) or {}, m.group(2)


MATH = re.compile(r"\$\$.+?\$\$|\\\[.+?\\\]|\\\(.+?\\\)|(?<![\\$\w])\$(?=\S)[^$\n]+?(?<=\S)\$(?!\w)", re.S)


def md(text, math=False):
    """Markdown -> (html, toc_html). With math=True, TeX is shielded from the
    Markdown parser and left verbatim for KaTeX's auto-render in the browser."""
    stash = []
    if math:
        def keep(m):
            stash.append(m.group(0))
            return f"MATHSTASH{len(stash) - 1}X"
        text = MATH.sub(keep, text)
    conv = markdown.Markdown(extensions=["extra", "sane_lists", "toc"],
                             extension_configs={"toc": {"toc_depth": "2-3"}})
    out = conv.convert(text)
    for i, tex in enumerate(stash):
        out = out.replace(f"MATHSTASH{i}X", esc(tex, quote=False))
    return out, getattr(conv, "toc", "")  # set by the toc extension


def items(section):
    """All entries of a section, newest first. An entry is either
    <section>/<slug>.md or <section>/<slug>/index.md (with sibling files)."""
    out = []
    for p in sorted((CONTENT / section).glob("*")):
        f = p / "index.md" if p.is_dir() else p
        if f.suffix != ".md" or not f.exists():
            continue
        meta, body = load(f)
        if meta.get("draft"):
            continue
        slug = p.name if p.is_dir() else p.stem
        meta.update(slug=slug, body=body, dir=p if p.is_dir() else None,
                    url=f"/{section}/{slug}/", date=str(meta.get("date", "")))
        out.append(meta)
    return sorted(out, key=lambda m: m["date"], reverse=True)


# ── writing ────────────────────────────────────────────────────────────────
BASE = (SRC / "base.html").read_text(encoding="utf-8")


def asset_version():
    h = hashlib.sha256()  # cache-busting only
    for p in sorted([SRC / "style.css", *SRC.glob("js/**/*.js")]):
        h.update(p.read_bytes())
    return h.hexdigest()[:8]


def page(url, title, content, description="", head="", scripts=""):
    nav = " ".join(f'<a href="{u}"{" aria-current=page" if url.startswith(u) else ""}>{n}</a>'
                   for n, u in NAV)
    full = f"{title} · {ME}" if title != ME else ME
    out = BASE
    fields = {"title": esc(full), "description": esc(description or "Hugo Weissbart — neuroscience of language."),
              "canonical": SITE + url, "nav": nav, "content": content, "head": head, "scripts": scripts,
              "year": str(date.today().year), "built": f"built {date.today().isoformat()}", "v": VERSION}
    for k, v in fields.items():
        out = out.replace("{{" + k + "}}", v)
    dest = OUT / url.strip("/") / "index.html" if not url.endswith(".html") else OUT / url.lstrip("/")
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(out, encoding="utf-8")
    if not url.endswith(".html"):
        pages.append(url)


def copy_assets(entry, url):
    """Copy non-Markdown files sitting next to an entry (images, .bib)."""
    if entry.get("dir"):
        for f in entry["dir"].iterdir():
            if f.suffix != ".md":
                (OUT / url.strip("/")).mkdir(parents=True, exist_ok=True)
                shutil.copy2(f, OUT / url.strip("/") / f.name)


# ── fragments ──────────────────────────────────────────────────────────────
def frame(tag, inner, more="", cls=""):
    more = f'<span class="more">{more}</span>' if more else ""
    return f'<section class="frame {cls}"><span class="tag">{esc(tag)}</span>{inner}{more}</section>'


def linkrow(links):
    a = [f'<a href="{esc(u)}">{esc(n)}</a>' for n, u in links if u]
    return f'<div class="links">{" ".join(a)}</div>' if a else ""


def authors(names):
    return ", ".join(f"<b>{esc(n)}</b>" if n == ME else esc(n) for n in names)


def pub_links(p):
    L = p.get("links", {})
    return [("pdf", L.get("pdf")), ("doi", f"https://doi.org/{p['doi']}" if p.get("doi") else None),
            ("code", L.get("code")), ("data", L.get("data"))]


def drop_field(bib, name):
    """Remove one `name = {...}` field from a BibTeX entry (brace-aware)."""
    m = re.search(rf"^\s*{name}\s*=\s*\{{", bib, re.M | re.I)
    if not m:
        return bib
    depth, i = 1, m.end()
    while i < len(bib) and depth:
        depth += {"{": 1, "}": -1}.get(bib[i], 0)
        i += 1
    end = bib.find("\n", i)
    return bib[:m.start()] + bib[end if end >= 0 else len(bib):]


def bibtex(p):
    """Collapsed BibTeX (minus the abstract) with a copy button; the full file is served as cite.bib."""
    f = p["dir"] / "cite.bib" if p.get("dir") else None
    if not f or not f.exists():
        return ""
    bid = f"bib-{p['slug']}"
    bib = drop_field(f.read_text(encoding="utf-8").strip(), "abstract")
    return (f'<details class="bib"><summary>bibtex</summary><pre id="{bid}">{esc(bib)}'
            f'</pre><button class="btn" type="button" data-copy="#{bid}">copy</button></details>')


def pub_entry(p, toggles=True):
    star = ' <span class="star" title="selected">*</span>' if p.get("featured") else ""
    venue = esc(p.get("venue", "")) + (" (preprint)" if p.get("type") == "preprint" else "")
    tog = ""
    if toggles:
        ab = f"<details><summary>abstract</summary><p>{esc(p['abstract'])}</p></details>" if p.get("abstract") else ""
        tog = f'<div class="toggles">{ab}{bibtex(p)}</div>'
    return (f'<li><span class="when">{p["date"][:4]}</span><div class="what">'
            f'<p class="title"><a href="{p["url"]}">{esc(p["title"])}</a>{star}</p>'
            f'<p class="meta">{authors(p.get("authors", []))}</p>'
            f'<p class="meta">{venue}</p>{linkrow(pub_links(p))}{tog}</div></li>')


def entry(e, sub=""):
    return (f'<li><span class="when">{e["date"][:7]}</span><div class="what">'
            f'<p class="title"><a href="{e["url"]}">{esc(e["title"])}</a></p>'
            + (f'<p class="meta">{sub}</p>' if sub else "")
            + (f'<p class="meta">{esc(e["summary"])}</p>' if e.get("summary") else "") + "</div></li>")


def kv(rows):
    return "<dl class=kv>" + "".join(f"<dt>{k}</dt><dd>{v}</dd>" for k, v in rows if v) + "</dl>"


def head(title, crumb=None, lede=""):
    """Path-style breadcrumb, always rooted at home: ~ / section /"""
    c = '<p class="crumb"><a href="/" title="home">~</a> /' + (
        f' <a href="{crumb[1]}">{crumb[0]}</a> /' if crumb else "") + "</p>"
    return c + f"<h1>{title}</h1>" + (f'<p class="lede">{lede}</p>' if lede else "")


def grid(cls, *cols):
    return f'<div class="grid {cls}">' + "".join(cols) + "</div>"


def stack(*parts, cls=""):
    return f'<div class="stack {cls}">' + "".join(parts) + "</div>"


def canvas_frame(tag, name, status="", hint="", cls="lab"):
    return frame(tag, f'<div class="sketch {cls}" data-sketch="{name}"><canvas aria-hidden="true"></canvas></div>'
                      f'<div class="status"><span>{status}</span><span>{hint}</span></div>', cls="bleed")


MODULE = '<script type="module" src="/js/{}?v={}"></script>'


# ── sections ───────────────────────────────────────────────────────────────
def build_publications(pubs):
    lst = "".join(pub_entry(p) for p in pubs)
    page("/publication/", "publications",
         head("publications", lede=f'{len(pubs)} papers, newest first. <span class="star">*</span> = selected. '
              'Full list on <a href="https://scholar.google.com/citations?user=Q55ttB0AAAAJ">scholar</a>.')
         + frame("all", f'<ol class="entries cards">{lst}</ol>'), "Publications by Hugo Weissbart.")
    for p in pubs:
        copy_assets(p, p["url"])
        meta = kv([("authors", authors(p.get("authors", []))), ("venue", esc(p.get("venue", ""))),
                   ("date", p["date"]), ("doi", f'<a href="https://doi.org/{esc(p["doi"])}">{esc(p["doi"])}</a>'
                                          if p.get("doi") else "")])
        cap = f'<figcaption>{esc(p["figure_credit"])}</figcaption>' if p.get("figure_credit") else ""
        fig = (f'<figure><img src="featured.png" alt="Figure from the paper" loading="lazy">{cap}</figure>'
               if p.get("dir") and (p["dir"] / "featured.png").exists() else "")
        body = f'<div class="prose">{md(p["body"])[0]}</div>' if p["body"].strip() else ""
        left = stack(frame("paper", meta + linkrow(pub_links(p)) + bibtex(p)),
                     frame("abstract", f"<p>{esc(p['abstract'])}</p>") if p.get("abstract") else "", body)
        page(p["url"], p["title"], head(esc(p["title"]), ("publications", "/publication/"))
             + grid("main-side", left, fig), p.get("summary", ""))


def poster_files(t):
    """(pdf_url, png_url) for a talk directory holding poster.pdf / poster.png."""
    d = t.get("dir")
    pdf = f'{t["url"]}poster.pdf' if d and (d / "poster.pdf").exists() else None
    png = f'{t["url"]}poster.png' if d and (d / "poster.png").exists() else None
    return pdf, png


def build_talks(talks):
    group = lambda t: "poster" if t.get("kind") == "poster" else "talk"  # noqa: E731
    n_talk = sum(group(t) == "talk" for t in talks)

    def card(t):
        pdf, png = poster_files(t)
        where = esc(" · ".join(x for x in [t.get("event"), t.get("location")] if x))
        thumb = (f'<a class="thumb" href="{pdf or t["url"]}"><img src="{png}" alt="Poster thumbnail" loading="lazy"></a>'
                 if png else "")
        return (f'<li data-group="{group(t)}"{" class=has-thumb" if png else ""}><span class="when">{t["date"][:7]}</span>'
                f'<div class="what"><p class="title"><a href="{t["url"]}">{esc(t["title"])}</a></p>'
                f'<p class="meta"><span class="badge {group(t)}">{esc(t.get("kind", "talk"))}</span> {where}</p>'
                + (f'<p class="meta">{esc(t["summary"])}</p>' if t.get("summary") else "")
                + (f'<div class="links"><a href="{pdf}">poster pdf</a></div>' if pdf else "") + f"</div>{thumb}</li>")

    radios = "".join(f'<input type="radio" name="show" id="show-{v}" value="{v}"{" checked" if v == "all" else ""}>'
                     f'<label for="show-{v}">{lab}</label>'
                     for v, lab in [("all", f"all {len(talks)}"), ("talk", f"talks {n_talk}"),
                                    ("poster", f"posters {len(talks) - n_talk}")])
    page("/talk/", "talks", head("talks &amp; posters",
                                 lede="Invited talks and seminars, and talks and posters at conferences.")
         + frame("all", f'<div class="filter" role="radiogroup" aria-label="show">{radios}</div>'
                        f'<ol class="entries cards talklist">{"".join(card(t) for t in talks)}</ol>', cls="talks"),
         "Talks and posters by Hugo Weissbart.")
    for t in talks:
        copy_assets(t, t["url"])
        pdf, png = poster_files(t)
        ev = esc(t.get("event", ""))
        if t.get("event_url"):
            ev = f'<a href="{esc(t["event_url"])}">{ev}</a>'
        links = list(t.get("links", {}).items()) + ([("poster pdf", pdf)] if pdf else [])
        info = frame(t.get("kind", "talk"), kv([("event", ev), ("where", esc(t.get("location", ""))),
                                                ("date", t["date"])]) + linkrow(links))
        abstract = frame("abstract", f"<p>{esc(t['abstract'])}</p>") if t.get("abstract") else ""
        body = f'<div class="prose">{md(t["body"])[0]}</div>' if t["body"].strip() else ""
        fig = (f'<figure class="poster"><a href="{pdf or png}"><img src="{png}" alt="Poster" loading="lazy"></a>'
               '<figcaption>click for the full poster (pdf)</figcaption></figure>' if png else "")
        page(t["url"], t["title"], head(esc(t["title"]), ("talks", "/talk/"))
             + (grid("main-side", stack(info, abstract, body), fig) if fig else grid("two", info, abstract) + body),
             t.get("summary", ""))


def build_misc(posts):
    page("/misc/", "misc", head("misc", lede="Side projects, art, odds and ends.")
         + frame("all", '<ol class="entries cards">' + "".join(entry(p, esc(p.get("subtitle", ""))) for p in posts)
                 + "</ol>"), "Side projects, art, odds and ends.")
    for p in posts:
        copy_assets(p, p["url"])
        img = f'<figure><img src="{esc(p["image"])}" alt=""></figure>' if p.get("image") else ""
        math = p.get("math", False)
        lede = esc(p.get("subtitle", "")) + f' · {p["date"]}'
        page(p["url"], p["title"], head(esc(p["title"]), ("misc", "/misc/"), lede)
             + grid("main-side", f'<div class="prose">{md(p["body"], math)[0]}</div>', img), p.get("summary", ""),
             head=KATEX_HEAD if math else "", scripts=KATEX_JS if math else "")


def build_tutorials():
    """content/tutorials/<series>/index.md + <series>/<page>.md, ordered by `order`."""
    series = []
    for d in sorted(p for p in (CONTENT / "tutorials").iterdir() if p.is_dir()):
        parts = []
        for f in sorted(d.glob("*.md")):
            meta, body = load(f)
            slug = d.name if f.stem == "index" else f"{d.name}/{f.stem}"
            meta.update(body=body, url=f"/tutorials/{slug}/", date=str(meta.get("date", "")),
                        root=f.stem == "index")
            parts.append(meta)
        parts.sort(key=lambda m: (not m["root"], m.get("order", 99)))  # index.md always first
        copy_assets({"dir": d}, f"/tutorials/{d.name}/")  # figures next to the pages
        series.append(parts)
    lst = "".join(entry(parts[0], " · ".join(f'<a href="{q["url"]}">{esc(q["title"])}</a>' for q in parts[1:]))
                  for parts in series)
    page("/tutorials/", "tutorials", head("tutorials") + frame("all", f'<ol class="entries cards">{lst}</ol>'),
         "Tutorials on temporal response functions and M/EEG analysis.")
    out = []
    for parts in series:
        for t in parts:
            body, toc = md(t["body"], math=t.get("math", False))
            side = '<ol class="entries compact">' + "".join(
                f'<li><span class="when">{j + 1:02d}</span><span class="kind">{"→" if q is t else ""}</span>'
                f'<a href="{q["url"]}">{esc(q["title"])}</a></li>' for j, q in enumerate(parts)) + "</ol>"
            tocf = frame("contents", f'<div class="toc">{toc}</div>') if t.get("toc") and "<li>" in toc else ""
            math = t.get("math", False)
            aside = stack(frame("series", side, cls="plain"), tocf, cls="sticky")
            prose = "prose wide" if t.get("wide") else "prose"  # wide: interactive pages use the full column
            scripts = (KATEX_JS if math else "") + "".join(MODULE.format(m, VERSION) for m in t.get("modules", []))
            page(t["url"], t["title"], head(esc(t["title"]), ("tutorials", "/tutorials/"))
                 + grid("side", aside, f'<div class="{prose}">{body}</div>'), t.get("summary", ""),
                 head=KATEX_HEAD if math else "", scripts=scripts)
            out.append(t)
    return out


def build_about(about):
    L = about["links"]
    links = [("cv", L.get("cv")), ("orcid", L.get("orcid")), ("scholar", L.get("scholar")),
             ("github", L.get("github")), ("researchgate", L.get("researchgate")), ("linkedin", L.get("linkedin"))]
    aff = about["affiliation"]

    def year(v):  # YAML may give str, int or datetime.date
        return str(v or "")[:4]

    exp = "".join(f'<li><span class="when">{year(e.get("start"))}–{year(e.get("end")) or "now"}</span><div class="what">'
                  f'<p class="title">{esc(e["title"])}</p><p class="meta">{esc(e["org"])}, {esc(e.get("where", ""))}'
                  f'</p><p class="meta">{esc(e.get("what", ""))}</p></div></li>' for e in about["experience"])
    edu = "".join(f'<li><span class="when">{year(e.get("year"))}</span><div class="what"><p class="title">'
                  f'{esc(e["what"])}</p><p class="meta">{esc(e["where"])}</p>'
                  + (f'<p class="meta">{esc(e["note"])}</p>' if e.get("note") else "") + "</div></li>"
                  for e in about["education"])

    def simple(rows):  # when / what (optionally linked) / where
        return '<ol class="entries">' + "".join(
            f'<li><span class="when">{esc(str(e["when"]))}</span><div class="what"><p class="title">'
            + (f'<a href="{esc(e["url"])}">{esc(e["what"])}</a>' if e.get("url") else esc(e["what"]))
            + f'</p><p class="meta">{esc(e.get("where", ""))}</p></div></li>' for e in rows) + "</ol>"
    email = L.get("email", "").removeprefix("mailto:")
    who = frame("who", grid("two", '<img class="logo" src="/img/avatar.png" alt="Logo: a brain wearing headphones">',
                            kv([("role", esc(about["role"])), ("at", f'<a href="{aff["url"]}">{esc(aff["name"])}</a>'),
                                ("email", f'<a href="mailto:{email}">{esc(email)}</a>')]) + linkrow(links)))
    page("/about/", "about", head("about")
         + grid("two", who, frame("bio", md(about["body"])[0]))
         + grid("two", frame("experience", f'<ol class="entries">{exp}</ol>'),
                frame("education", f'<ol class="entries">{edu}</ol>'))
         + grid("two", frame("teaching", simple(about.get("teaching", []))),
                frame("supervision", simple(about.get("supervision", [])))), about["tagline"])


def build_lab():
    meta, body = load(CONTENT / "lab.md")
    sketches = grid("three",
                    canvas_frame("flow field", "flow", "perlin flow · trails", "move: vortex · click: reseed"),
                    canvas_frame("flock", "boids", "boids · reynolds 1987", "move: predator · click: scatter"),
                    canvas_frame("aggregate", "dla", "diffusion-limited aggregation", "click: new seed"),
                    canvas_frame("mandala", "radial", "radial beauty · 2020 sketch", "auto · click: next figure"),
                    canvas_frame("automaton", "ca", "elementary 1d cellular automata", "click: next rule"),
                    canvas_frame("isosurface", "metaballs", "metaballs · marching squares", "hover: 3d · click: pulse"))
    lede = "<br>".join(esc(l) for l in meta.get("lede", [meta.get("summary", "")]))
    page("/lab/", "lab", head(esc(meta.get("title", "lab")), lede=lede)
         + sketches + frame("sketchbook", f'<div class="prose">{md(body)[0]}</div>'),
         meta.get("summary", ""), scripts=MODULE.format("lab.js", VERSION))


def build_home(about, pubs, talks, posts, tuts):
    hubs = json.dumps([{"label": n, "href": u} for n, u in NAV])
    net = frame("network", f"<div class=\"sketch net\" id=\"net\" data-hubs='{hubs}'><canvas aria-hidden=\"true\"></canvas></div>"
                '<div class="status"><span id="net-status">kuramoto</span>'
                '<span>cursor: stronger coupling, nearby nodes sync · hover a section: it spreads · click: rewire nearby · <button class="btn" type="button" id="net-rewire">rewire all</button></span></div>', cls="bleed")
    L = about["links"]
    hello = frame("hello", f"<p>{esc(about['tagline'])}</p>" + md(about["body"])[0]
                  + linkrow([("email", L.get("email")), ("cv", L.get("cv")), ("scholar", L.get("scholar")),
                             ("orcid", L.get("orcid")), ("github", L.get("github"))]), cls="hello")
    sel = frame("selected papers", '<ol class="entries">' + "".join(pub_entry(p, toggles=False) for p in pubs
                                                               if p.get("featured")) + "</ol>",
                '<a href="/publication/">all →</a>', cls="papers")
    log = [(p["date"], "paper", p) for p in pubs] + [(t["date"], t.get("kind", "talk"), t) for t in talks] \
        + [(p["date"], "misc", p) for p in posts] + [(t["date"], "tutorial", t) for t in tuts if t.get("date")]
    log.sort(key=lambda x: x[0], reverse=True)
    logf = frame("log", '<ol class="entries compact">' + "".join(
        f'<li><span class="when">{d[:7]}</span><span class="kind">{k}</span><a href="{e["url"]}">{esc(e["title"])}</a></li>'
        for d, k, e in log[:12]) + "</ol>", cls="log")
    page("/", ME, net + grid("home", hello, sel, logf), about["tagline"],
         scripts=MODULE.format("network.js", VERSION))


def build_extras():
    page("/404.html", "not found", head("404", lede="Nothing here: the site was rebuilt in 2026. "
                                        'Try <a href="/">home</a> or <a href="/publication/">publications</a>.')
         + canvas_frame("lost", "dla-center", "while you are here: an aggregate", "click: new seed"),
         scripts=MODULE.format("lab.js", VERSION))
    urls = "".join(f"<url><loc>{SITE}{u}</loc></url>" for u in sorted(pages))
    (OUT / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns='
                                     f'"http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n')
    (OUT / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {SITE}/sitemap.xml\n")


# ── main ───────────────────────────────────────────────────────────────────
def build():
    global VERSION
    t0 = time.time()
    pages.clear()
    VERSION = asset_version()
    try:
        if OUT.exists():
            shutil.rmtree(OUT)
    except OSError as e:  # e.g. a file held open: never build on top of stale output
        sys.exit(f"cannot clean {OUT}: {e}")
    shutil.copytree(STATIC, OUT)
    shutil.copy2(SRC / "style.css", OUT / "style.css")
    shutil.copytree(SRC / "js", OUT / "js")
    about_meta, about_body = load(CONTENT / "about.md")
    about = {**about_meta, "body": about_body}
    pubs, talks, posts = items("publication"), items("talk"), items("misc")
    build_publications(pubs)
    build_talks(talks)
    build_misc(posts)
    tuts = build_tutorials()
    build_about(about)
    build_lab()
    build_home(about, pubs, talks, posts, tuts)
    build_extras()
    print(f"built {len(pages)} pages -> {OUT.relative_to(ROOT)}/ in {time.time() - t0:.2f}s")


def serve(port=8000):
    import functools
    import http.server
    import threading

    def stamp():
        return max(p.stat().st_mtime for d in (CONTENT, SRC, STATIC) for p in d.rglob("*")) \
            + Path(__file__).stat().st_mtime

    def watch():
        last = stamp()
        while True:
            time.sleep(0.7)
            now = stamp()
            if now != last:
                last = now
                try:
                    build()
                except Exception as e:  # keep serving; show the error
                    print("build failed:", e)

    threading.Thread(target=watch, daemon=True).start()
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(OUT))
    print(f"serving http://localhost:{port}/  (ctrl-c to stop)")
    http.server.ThreadingHTTPServer(("", port), handler).serve_forever()


if __name__ == "__main__":
    build()
    if sys.argv[1:2] == ["serve"]:
        port = sys.argv[2] if len(sys.argv) > 2 else "8000"
        if not port.isdigit():
            sys.exit(f"port must be a number, got {port!r}")
        serve(int(port))
