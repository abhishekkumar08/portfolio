// WebMCP: exposes the portfolio's content as read-only tools to in-browser AI agents.
// Loaded only when the browser supports it, so visitors on other browsers download nothing extra.
import content from "./content.json";

const ctx = document.modelContext ?? navigator.modelContext;

const groups = content.projects.groups;
const projects = groups.flatMap((g) => g.items.map((p) => ({ ...p, group: g.name })));
const lower = (s) => String(s ?? "").toLowerCase();
const json = (v) => JSON.stringify(v, null, 2);
const pick = (p) => ({ name: p.name, group: p.group, summary: p.short ?? p.description, stack: p.stack ?? p.tags, links: p.links });

const SECTIONS = {
  about: "/#about",
  experience: "/#experience",
  skills: "/#skills",
  projects: "/#projects",
  contact: "/#contact",
  "all-projects": "/projects/",
  universe: content.site.universe,
  resume: content.site.resume,
};

const readOnly = { readOnlyHint: true };

const tools = [
  {
    name: "get_profile",
    description: "Who Abhishek Kumar is: role, employer, summary, what he is open to, and how to contact him.",
    inputSchema: { type: "object", properties: {} },
    annotations: readOnly,
    execute: async () =>
      json({
        name: content.site.name,
        role: content.site.role,
        company: content.site.company,
        summary: content.about.paragraphs,
        openTo: content.contact.heading,
        email: content.site.email,
        linkedin: content.site.linkedin,
        github: content.site.github,
        resume: content.site.resume,
        education: content.contact.education,
      }),
  },
  {
    name: "get_experience",
    description: "Work history with the delivered outcomes for each role, grouped by theme.",
    inputSchema: { type: "object", properties: { company: { type: "string", description: "Optional company name filter" } } },
    annotations: readOnly,
    execute: async ({ company } = {}) =>
      json(
        content.experience.roles
          .filter((r) => !company || lower(r.company).includes(lower(company)))
          .map((r) => ({
            company: r.company,
            title: r.title,
            dates: r.dates,
            scope: r.scope,
            highlights: r.groups.map((g) => ({ theme: g.name, outcomes: g.bullets })),
            recognition: r.highlight,
            stack: r.tags,
          })),
      ),
  },
  {
    name: "list_skills",
    description: "Skills grouped by area, each with years of experience or the year it was started.",
    inputSchema: { type: "object", properties: { group: { type: "string", description: "Optional group name, e.g. Frontend, AI and agents" } } },
    annotations: readOnly,
    execute: async ({ group } = {}) =>
      json(
        content.skills.groups
          .filter((g) => !group || lower(g.name).includes(lower(group)))
          .map((g) => ({ group: g.name, skills: g.items.map((i) => ({ name: i.name, ...(i.since ? { since: i.since } : { years: i.years }) })) })),
      ),
  },
  {
    name: "list_projects",
    description: "Side projects and products with a one-line summary and tech stack. Filter by group or search by keyword (name, technology or topic).",
    inputSchema: {
      type: "object",
      properties: {
        group: { type: "string", description: `Optional group: ${groups.map((g) => g.name).join(", ")}` },
        query: { type: "string", description: "Optional keyword, e.g. React Native, RAG, design system" },
      },
    },
    annotations: readOnly,
    execute: async ({ group, query } = {}) =>
      json(
        projects
          .filter((p) => !group || lower(p.group).includes(lower(group)))
          .filter((p) => !query || lower([p.name, p.description, ...(p.stack ?? []), ...p.tags, ...(p.highlights ?? [])].join(" ")).includes(lower(query)))
          .map(pick),
      ),
  },
  {
    name: "get_project",
    description: "Full detail for one project: what it does, key facts, complete tech stack and links.",
    inputSchema: { type: "object", properties: { name: { type: "string", description: "Project name, e.g. AceLab, MoneyWise, Tegaki" } }, required: ["name"] },
    annotations: readOnly,
    execute: async ({ name }) => {
      const p = projects.find((x) => lower(x.name) === lower(name)) ?? projects.find((x) => lower(x.name).includes(lower(name)));
      return p ? json({ name: p.name, group: p.group, headline: p.stat, description: p.description, highlights: p.highlights ?? [], stack: p.stack ?? p.tags, links: p.links }) : `No project matches "${name}". Use list_projects to see names.`;
    },
  },
  {
    name: "get_recognition",
    description: "Awards and recognition, with context for each.",
    inputSchema: { type: "object", properties: {} },
    annotations: readOnly,
    execute: async () => json(content.contact.awards),
  },
  {
    name: "go_to",
    description: "Take the visitor to a part of the site. Sections: about, experience, skills, projects, contact, all-projects, universe (the 3D journey), resume.",
    inputSchema: { type: "object", properties: { target: { type: "string", enum: Object.keys(SECTIONS) } }, required: ["target"] },
    execute: async ({ target }) => {
      const href = SECTIONS[target];
      if (!href) return `Unknown target "${target}". Options: ${Object.keys(SECTIONS).join(", ")}.`;
      const hash = href.startsWith("/#") ? href.slice(1) : null;
      if (hash && location.pathname === "/") document.querySelector(hash)?.scrollIntoView({ behavior: "smooth" });
      else location.assign(href);
      return `Opened ${target}.`;
    },
  },
];

if (ctx?.registerTool) {
  const controller = new AbortController();
  addEventListener("pagehide", () => controller.abort());
  for (const tool of tools) {
    Promise.resolve(ctx.registerTool(tool, { signal: controller.signal })).catch(() => {});
  }
}
