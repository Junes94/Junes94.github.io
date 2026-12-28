# junes94.github.io

Personal homepage of Junesu Lee: https://junes94.github.io

The content is edited in a private Notion page. A GitHub Actions workflow reads that page every hour and rewrites `index.html` when something changed. Do not edit `index.html` by hand, because the next sync replaces it.

- `template.html`: layout and styles
- `render.mjs`: turns Notion blocks into HTML
- `sync.mjs`: reads the Notion page (needs the `NOTION_TOKEN` repository secret)
- `.github/workflows/sync.yml`: hourly schedule and manual run
