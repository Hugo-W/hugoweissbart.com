# hugoweissbart.com

Personal academic site, hand-rolled: own templates, own `build.py`, own sketches. No site generator.
The previous Hugo/Wowchemy site is archived on branch `hugo-legacy`.

## Use

```sh
uv venv .venv && uv pip install -p .venv -r requirements.txt   # once (markdown, pyyaml)
.venv/bin/python build.py          # -> public/
.venv/bin/python build.py serve    # http://localhost:8000, rebuilds on change
```

## Layout

| path | what |
|------|------|
| `build.py` | the whole build: read content, render pages, copy assets, sitemap |
| `src/base.html` | the one page shell (`{{placeholders}}`) |
| `src/style.css` | the one stylesheet (design rules at the top) |
| `src/js/` | `site.js` theme + copy · `network.js` home Kuramoto nav · `ca.js` lab automaton · `portrait.js` ASCII portrait · `math.js` KaTeX |
| `content/` | Markdown + YAML front matter, one folder per section (below) |
| `static/` | copied verbatim: PDFs, CV, images, favicon, `_redirects` |
| `notes/` | design notes and ideas |

## Content

- `content/about.md`: name, role, links, experience, education; body = bio
- `content/publication/<slug>/index.md` + `cite.bib` (+ `featured.png`): `featured: true` puts it on the home page
- `content/talk/<slug>.md`, `content/post/<slug>/index.md`
- `content/tutorials/<series>/index.md` + `<page>.md`: `order:` sets the order, `math: true` loads KaTeX, `toc: true` adds contents
- `content/lab.md`: the lab page text / ideas queue

URLs match the old Hugo site (`/publication/<slug>/`, `/talk/…`, `/post/…`, `/tutorials/trfs/…`);
`static/_redirects` maps the rest (Cloudflare Pages format).

## Design rules

Monospace only · 1px lines, right angles · one accent (signal orange) · no gradients, shadows, radii ·
light/dark/auto · sketches are text (ASCII) or canvas, plain JS, paused off-screen, static under reduced-motion.

## Next

1. Deploy: Cloudflare Pages preview (build `python build.py`, output `public/`), then domain cutover
2. Content: update role/experience (stale since 2023), more talks, TRF tutorial "forward model" section
3. Sketches: see `content/lab.md` (parcellated brain nav, connectome Kuramoto, shader fields)
