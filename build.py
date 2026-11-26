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
       ("notes", "/post/"), ("lab", "/lab/"), ("about", "/about/")]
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
    for p in sorted([SRC / "style.css", *SRC.glob("js/*.js")]):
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


def pub_links(p, page_links=False):
    L = p.get("links", {})
    rows = [("pdf", L.get("pdf")), ("doi", f"https://doi.org/{p['doi']}" if p.get("doi") else None),
            ("code", L.get("code")), ("data", L.get("data"))]
    if not page_links and p.get("dir") and (p["dir"] / "cite.bib").exists():
        rows.append(("bib", p["url"] + "cite.bib"))
    return rows


def pub_entry(p, abstract=True):
    star = ' <span class="star" title="selected">*</span>' if p.get("featured") else ""
    ab = (f"<details><summary>abstract</summary><p>{esc(p['abstract'])}</p></details>"
          if abstract and p.get("abstract") else "")
    venue = esc(p.get("venue", "")) + (" (preprint)" if p.get("type") == "preprint" else "")
    return (f'<li><span class="when">{p["date"][:4]}</span><div class="what">'
            f'<p class="title"><a href="{p["url"]}">{esc(p["title"])}</a>{star}</p>'
            f'<p class="meta">{authors(p.get("authors", []))}</p>'
            f'<p class="meta">{venue}</p>{linkrow(pub_links(p))}{ab}</div></li>')


def entry(e, sub=""):
    return (f'<li><span class="when">{e["date"][:7]}</span><div class="what">'
            f'<p class="title"><a href="{e["url"]}">{esc(e["title"])}</a></p>'
            + (f'<p class="meta">{sub}</p>' if sub else "")
            + (f'<p class="meta">{esc(e["summary"])}</p>' if e.get("summary") else "") + "</div></li>")


def kv(rows):
    return "<dl class=kv>" + "".join(f"<dt>{k}</dt><dd>{v}</dd>" for k, v in rows if v) + "</dl>"


# ── sections ───────────────────────────────────────────────────────────────
def build_publications(pubs):
    lst = "".join(pub_entry(p) for p in pubs)
    page("/publication/", "publications", f"<h1>publications</h1>"
         f'<p class="dim">{len(pubs)} papers, newest first. <span class="star">*</span> = selected. '
         f'Full list on <a href="https://scholar.google.com/citations?user=Q55ttB0AAAAJ">scholar</a>.</p>'
         + frame("all", f'<ol class="entries">{lst}</ol>'),
         "Publications by Hugo Weissbart.")
    for p in pubs:
        copy_assets(p, p["url"])
        meta = kv([("authors", authors(p.get("authors", []))), ("venue", esc(p.get("venue", ""))),
                   ("date", p["date"]), ("doi", f'<a href="https://doi.org/{esc(p["doi"])}">{esc(p["doi"])}</a>'
                                          if p.get("doi") else "")])
        fig = ('<figure><img src="featured.png" alt="Figure from the paper" loading="lazy"></figure>'
               if p.get("dir") and (p["dir"] / "featured.png").exists() else "")
        bib = ""
        if p.get("dir") and (p["dir"] / "cite.bib").exists():
            src = (p["dir"] / "cite.bib").read_text(encoding="utf-8").strip()
            bib = frame("cite", f'<pre id="bib">{esc(src)}</pre><div class="status"><span>'
                                f'<a href="cite.bib" download>cite.bib</a></span>'
                                f'<button class="btn" data-copy="#bib">copy</button></div>')
        body = md(p["body"])[0] if p["body"].strip() else ""
        page(p["url"], p["title"],
             f'<p class="dim"><a href="/publication/">publications</a> /</p><h1>{esc(p["title"])}</h1>'
             + frame("paper", meta + linkrow(pub_links(p, True)))
             + (frame("abstract", f"<p>{esc(p['abstract'])}</p>") if p.get("abstract") else "")
             + fig + body + bib, p.get("summary", ""))


def build_talks(talks):
    def sub(t):
        return esc(" · ".join(x for x in [t.get("kind"), t.get("event"), t.get("location")] if x))

    page("/talk/", "talks", "<h1>talks &amp; posters</h1>"
         + frame("all", '<ol class="entries">' + "".join(entry(t, sub(t)) for t in talks) + "</ol>"),
         "Talks and posters by Hugo Weissbart.")
    for t in talks:
        ev = esc(t.get("event", ""))
        if t.get("event_url"):
            ev = f'<a href="{esc(t["event_url"])}">{ev}</a>'
        page(t["url"], t["title"],
             f'<p class="dim"><a href="/talk/">talks</a> /</p><h1>{esc(t["title"])}</h1>'
             + frame(t.get("kind", "talk"), kv([("event", ev), ("where", esc(t.get("location", ""))),
                                                 ("date", t["date"])]) + linkrow(t.get("links", {}).items()))
             + (frame("abstract", f"<p>{esc(t['abstract'])}</p>") if t.get("abstract") else "")
             + md(t["body"])[0], t.get("summary", ""))


def build_posts(posts):
    page("/post/", "notes", "<h1>notes</h1>"
         + frame("all", '<ol class="entries">' + "".join(entry(p, esc(p.get("subtitle", ""))) for p in posts) + "</ol>"),
         "Notes and side projects.")
    for p in posts:
        copy_assets(p, p["url"])
        img = f'<figure><img src="{esc(p["image"])}" alt=""></figure>' if p.get("image") else ""
        math = p.get("math", False)
        page(p["url"], p["title"],
             f'<p class="dim"><a href="/post/">notes</a> / {p["date"]}</p><h1>{esc(p["title"])}</h1>'
             + (f'<p class="dim">{esc(p["subtitle"])}</p>' if p.get("subtitle") else "")
             + img + f'<div class="prose">{md(p["body"], math)[0]}</div>', p.get("summary", ""),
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
        series.append(parts)
    lst = ""
    for parts in series:
        root = parts[0]
        sub = " · ".join(f'<a href="{q["url"]}">{esc(q["title"])}</a>' for q in parts[1:])
        lst += entry(root, sub)
    page("/tutorials/", "tutorials", "<h1>tutorials</h1>" + frame("all", f'<ol class="entries">{lst}</ol>'),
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
            page(t["url"], t["title"],
                 f'<p class="dim"><a href="/tutorials/">tutorials</a> /</p><h1>{esc(t["title"])}</h1>'
                 + frame("series", side, cls="plain") + tocf
                 + f'<div class="prose">{body}</div>', t.get("summary", ""),
                 head=KATEX_HEAD if math else "", scripts=KATEX_JS if math else "")
            out.append(t)
    return out


def build_about(about):
    L = about["links"]
    links = [("email", L.get("email")), ("cv", L.get("cv")), ("orcid", L.get("orcid")),
             ("scholar", L.get("scholar")), ("github", L.get("github")),
             ("researchgate", L.get("researchgate")), ("linkedin", L.get("linkedin"))]
    aff = about["affiliation"]
    def year(v):  # YAML may give str, int or datetime.date
        return str(v or "")[:4]

    exp = "".join(f'<li><span class="when">{year(e.get("start"))}–{year(e.get("end")) or "now"}</span><div class="what">'
                  f'<p class="title">{esc(e["title"])}</p><p class="meta">{esc(e["org"])}, {esc(e.get("where", ""))}'
                  f'</p><p class="meta">{esc(e.get("what", ""))}</p></div></li>' for e in about["experience"])
    edu = "".join(f'<li><span class="when">{year(e.get("year"))}</span><div class="what"><p class="title">{esc(e["what"])}'
                  f'</p><p class="meta">{esc(e["where"])}</p></div></li>' for e in about["education"])
    email = L.get("email", "").removeprefix("mailto:")
    portrait = ('<div class="portrait"><div class="sketch" data-portrait="/img/avatar.png" role="button" '
                'tabindex="0" aria-label="toggle photo / ascii" title="click: photo / ascii"><img src="/img/avatar.png" alt="Portrait of Hugo Weissbart"></div><div>'
                + kv([("role", esc(about["role"])), ("at", f'<a href="{aff["url"]}">{esc(aff["name"])}</a>'),
                      ("email", f'<a href="mailto:{email}">{esc(email)}</a>')])
                + linkrow(links[1:]) + "</div></div>")
    page("/about/", "about", "<h1>about</h1>" + frame("who", portrait)
         + frame("bio", md(about["body"])[0]) + frame("experience", f'<ol class="entries">{exp}</ol>')
         + frame("education", f'<ol class="entries">{edu}</ol>'), about["tagline"],
         scripts='<script src="/js/portrait.js" defer></script>')


def build_lab():
    meta, body = load(CONTENT / "lab.md")
    ca = ('<div class="sketch" id="ca"><pre class="ascii" aria-label="elementary cellular automaton"></pre></div>'
          '<div class="status"><span id="ca-status"></span><span>'
          '<button class="btn" data-ca="prev">rule -</button> <button class="btn" data-ca="next">rule +</button> '
          '<button class="btn" data-ca="rand">random</button> <button class="btn" data-ca="seed">seed</button>'
          '</span></div>')
    page("/lab/", "lab", f"<h1>{esc(meta.get('title', 'lab'))}</h1>"
         + f'<p class="dim">{esc(meta.get("summary", ""))}</p>'
         + frame("elementary automaton", ca) + frame("sketchbook", f'<div class="prose">{md(body)[0]}</div>'),
         meta.get("summary", ""), scripts='<script src="/js/ca.js" defer></script>')


def build_home(about, pubs, talks, posts, tuts):
    hubs = json.dumps([{"label": n, "href": u} for n, u in NAV])
    net = (f"<div class=\"sketch\" id=\"net\" data-hubs='{hubs}'><pre class=\"ascii\" aria-hidden=\"true\"></pre></div>"
           '<div class="status"><span id="net-status">coupled oscillators</span>'
           '<span>move to couple · click a node</span></div>')
    L = about["links"]
    hello = (f"<p>{esc(about['tagline'])}</p>" + md(about["body"])[0]
             + linkrow([("email", L.get("email")), ("cv", L.get("cv")), ("scholar", L.get("scholar")),
                        ("orcid", L.get("orcid")), ("github", L.get("github"))]))
    sel = '<ol class="entries">' + "".join(pub_entry(p, abstract=False) for p in pubs if p.get("featured")) + "</ol>"
    log = [(p["date"], "paper", p) for p in pubs] + [(t["date"], t.get("kind", "talk"), t) for t in talks] \
        + [(p["date"], "note", p) for p in posts] + [(t["date"], "tutorial", t) for t in tuts if t.get("date")]
    log.sort(key=lambda x: x[0], reverse=True)
    logl = '<ol class="entries compact">' + "".join(
        f'<li><span class="when">{d[:7]}</span><span class="kind">{k}</span><a href="{e["url"]}">{esc(e["title"])}</a></li>'
        for d, k, e in log[:10]) + "</ol>"
    page("/", ME, frame("network", net) + frame("hello", hello)
         + frame("selected papers", sel, '<a href="/publication/">all →</a>')
         + frame("log", logl), about["tagline"], scripts='<script src="/js/network.js" defer></script>')


def build_extras():
    page("/404.html", "not found", "<h1>404</h1>" + frame("lost", "<pre class=ascii>"
         "   .  .   .        .\n .   .  :  signal lost  .\n   .     .   .    .  \n</pre>"
         '<p>Nothing here. The site was rebuilt in 2026; try <a href="/">home</a> '
         'or <a href="/publication/">publications</a>.</p>'))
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
    if OUT.exists():
        try:
            shutil.rmtree(OUT)
        except OSError as e:  # e.g. a file held open; never build on top of stale output
            sys.exit(f"cannot clean {OUT}: {e}")
    shutil.copytree(STATIC, OUT)
    shutil.copy2(SRC / "style.css", OUT / "style.css")
    shutil.copytree(SRC / "js", OUT / "js")
    about_meta, about_body = load(CONTENT / "about.md")
    about = {**about_meta, "body": about_body}
    pubs, talks, posts = items("publication"), items("talk"), items("post")
    build_publications(pubs)
    build_talks(talks)
    build_posts(posts)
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
        serve(int(sys.argv[2]) if len(sys.argv) > 2 else 8000)
