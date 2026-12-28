// Turns Notion API blocks into the homepage HTML. Pure functions, no network.
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const plain = (rt = []) => rt.map((r) => r.plain_text).join("").trim();
const safeUrl = (u) => /^(https?:|mailto:|tel:)/i.test(u || "");

export function rich(rt = []) {
  return rt.map((r) => {
    let h = esc(r.plain_text).replace(/\n/g, "<br>");
    if (r.annotations?.italic) h = `<i>${h}</i>`;
    if (r.annotations?.bold) h = `<b>${h}</b>`;
    if (safeUrl(r.href)) h = `<a href="${esc(r.href)}">${h}</a>`;
    return h;
  }).join("").trim();
}

// Titles are already bold on the page, so bold set in Notion is dropped there.
const noBold = (rt) => rt.map((r) => ({ ...r, annotations: { ...r.annotations, bold: false } }));

const IGNORED = new Set(["callout", "divider", "table_of_contents"]);

function rows(table) {
  const [head, ...body] = table.children.map((r) => r.table_row.cells);
  const keys = head.map((c) => plain(c).toLowerCase());
  return body
    .map((cells) => Object.fromEntries(keys.map((k, i) => [k, cells[i] || []])))
    .filter((r) => Object.values(r).some((c) => plain(c)));
}

function renderTable(table) {
  const data = rows(table);
  if (!data.length) return "";
  const keys = Object.keys(data[0]);
  if (!keys.includes("title")) throw new Error(`A table is missing its "Title" column (columns: ${keys.join(", ")})`);
  const cls = { title: "t", authors: "a" };
  const dated = keys.includes("when");
  const items = data.map((r) => {
    const lines = keys.filter((k) => k !== "when" && plain(r[k]))
      .map((k) => `<p class="${cls[k] || "v"}">${rich(k === "title" ? noBold(r[k]) : r[k])}</p>`).join("");
    return dated ? `   <li><span class="w">${rich(r.when)}</span><div>${lines}</div></li>` : `   <li>${lines}</li>`;
  });
  return `  <ul${dated ? ' class="d"' : ""}>\n${items.join("\n")}\n  </ul>`;
}

function renderBody(blocks, warn) {
  const out = [];
  let bullets = [];
  const flush = () => { if (bullets.length) out.push(`  <ul class="b">\n${bullets.join("\n")}\n  </ul>`); bullets = []; };
  for (const b of blocks) {
    const rt = b[b.type]?.rich_text;
    if (b.type === "bulleted_list_item" || b.type === "numbered_list_item") { bullets.push(`   <li>${rich(rt)}</li>`); continue; }
    flush();
    if (b.type === "table") out.push(renderTable(b));
    else if (b.type === "heading_2" || b.type === "heading_3") out.push(`  <h3>${rich(noBold(rt))}</h3>`);
    else if (b.type === "paragraph") { if (plain(rt)) out.push(`  <p>${rich(rt)}</p>`); }
    else if (b.type === "quote") out.push(`  <p class="src">${rich(rt)}</p>`);
    else if (!IGNORED.has(b.type)) warn(`Skipped a "${b.type}" block: this block type is not shown on the homepage.`);
  }
  flush();
  return out.filter(Boolean).join("\n");
}

function fields(blocks, section) {
  const table = blocks.find((b) => b.type === "table");
  if (!table) throw new Error(`The "${section}" section has no table.`);
  return table.children.slice(1).map((r) => r.table_row.cells).filter((c) => plain(c[0]) && plain(c[1]));
}

function contactValue(rt) {
  const text = plain(rt);
  if (rt.some((r) => r.href)) return rich(rt);
  return text.split("\n").map((s) => s.trim()).filter(Boolean).map((s) => {
    if (/^\S+@\S+\.\S+$/.test(s)) return `<a href="mailto:${esc(s)}">${esc(s)}</a>`;
    if (/^\+[\d\s-]+$/.test(s)) return `<a href="tel:${s.replace(/[^\d+]/g, "")}">${esc(s)}</a>`;
    return esc(s);
  }).join("<br>");
}

export function render(blocks, template, lastEdited, warn = console.warn) {
  const sections = [];
  for (const b of blocks) {
    if (b.type === "heading_1") sections.push({ title: plain(b.heading_1.rich_text), blocks: [] });
    else if (sections.length) sections.at(-1).blocks.push(b);
  }
  const take = (name) => {
    const i = sections.findIndex((s) => s.title.toLowerCase() === name.toLowerCase());
    if (i < 0) throw new Error(`The Notion page has no "${name}" heading (Heading 1). Homepage left unchanged.`);
    return sections.splice(i, 1)[0];
  };
  const profile = Object.fromEntries(fields(take("Profile").blocks, "Profile").map(([k, v]) => [plain(k).toLowerCase(), v]));
  for (const k of ["name", "role", "introduction"]) if (!profile[k]) throw new Error(`Profile is missing "${k}". Homepage left unchanged.`);
  const contact = take("Contact");
  if (!sections.length) throw new Error("No content sections found. Homepage left unchanged.");

  const used = new Set(["contact"]);
  for (const s of sections) {
    const base = s.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "section";
    s.id = base;
    for (let n = 2; used.has(s.id); n++) s.id = `${base}-${n}`;
    used.add(s.id);
  }
  const values = {
    name: esc(plain(profile.name)),
    koreanName: profile["korean name"] ? `<span lang="ko">${esc(plain(profile["korean name"]))}</span>` : "",
    role: rich(profile.role),
    introduction: rich(profile.introduction),
    description: esc(plain(profile.introduction).replace(/\s+/g, " ")),
    nav: [...sections, { id: "contact", title: contact.title }].map((s) => `<a href="#${s.id}">${esc(s.title)}</a>`).join(""),
    sections: sections.map((s) => `<section id="${s.id}">\n <h2>${esc(s.title)}</h2>\n <div class="body">\n${renderBody(s.blocks, warn)}\n </div>\n</section>`).join("\n\n"),
    contact: `<section id="contact">\n   <h2>${esc(contact.title)}</h2>\n   <dl>\n${fields(contact.blocks, "Contact").map(([k, v]) => `    <dt>${esc(plain(k))}</dt><dd>${contactValue(v)}</dd>`).join("\n")}\n   </dl>\n  </section>`,
    updated: new Date(lastEdited).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "Asia/Seoul" }),
  };
  return template.replace(/\{\{(\w+)\}\}/g, (_, k) => values[k]);
}
