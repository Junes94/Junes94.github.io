// Reads the Notion page and rewrites index.html.
import { readFileSync, writeFileSync } from "node:fs";
import { render } from "./render.mjs";

// Shows the reason on the run page, where it can be read without opening the log.
process.on("uncaughtException", (e) => {
  console.log(`::error title=Homepage not updated::${String(e.message).replace(/\r?\n/g, " ")}`);
  process.exit(1);
});

const token = process.env.NOTION_TOKEN?.trim();
const pageId = process.env.NOTION_PAGE_ID;
if (!token || !pageId) throw new Error("NOTION_TOKEN (repository secret) or NOTION_PAGE_ID is not set.");

async function api(path) {
  for (let i = 0; ; i++) {
    const res = await fetch(`https://api.notion.com/v1/${path}`, {
      headers: { Authorization: `Bearer ${token}`, "Notion-Version": "2022-06-28" },
    });
    if (res.ok) return res.json();
    if (i < 4 && (res.status === 429 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, 1000 * (Number(res.headers.get("retry-after")) || 2 ** i)));
      continue;
    }
    throw new Error(`Notion API ${res.status}: ${(await res.json().catch(() => ({}))).message || res.statusText}`);
  }
}

async function children(id) {
  const all = [];
  let cursor;
  do {
    const r = await api(`blocks/${id}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ""}`);
    all.push(...r.results);
    cursor = r.has_more ? r.next_cursor : null;
  } while (cursor);
  for (const b of all) if (b.type === "table") b.children = await children(b.id);
  return all;
}

const page = await api(`pages/${pageId}`);
const html = render(await children(pageId), readFileSync("template.html", "utf8"), page.last_edited_time);
writeFileSync("index.html", html);
console.log("index.html written.");
