# hugoweissbart.com

Personal academic site, hand-rolled: own templates, own `build.py`, no site generator.
The previous Hugo/Wowchemy site is archived on branch/tag `hugo-legacy`.

## Layout
- `content/` — Markdown + YAML front matter (migrated as-is from the Hugo site; to be trimmed)
- `static/`  — copied verbatim to the output (PDFs, CV, images, favicon)
- `src/`     — page templates + `styles.css` (salvaged from the `vibe/website-rework-minimal-js` draft)
- `notes/`   — design notes / ideas (3D brain + Kuramoto vision from the draft)
- `public/`  — build output (gitignored)

## Plan
1. `build.py`: content + `cite.bib` → HTML pages into `public/`
2. Migrate content (publications, talks, TRF tutorial with math + iframe app, post, about/CV)
3. Design polish (dark mode, mobile)
4. Deploy: Cloudflare Pages preview → `_redirects` for old Hugo URLs → domain cutover
5. Later: three.js brain, loaded only on its own page
