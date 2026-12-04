import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = import.meta.dirname;
const mainHtml = resolve(root, "index.html");
const projectsHtml = resolve(root, "projects/index.html");
const universeHtml = resolve(root, "universe/index.html");

// Renders src/site/content.json into the main page and the projects page (body + SEO head + JSON-LD) at build and dev time.
function siteHtml() {
  return {
    name: "site-html",
    transformIndexHtml: {
      order: "pre",
      async handler(html, ctx) {
        const isUniverse = ctx.filename === universeHtml;
        const page = ctx.filename === mainHtml ? "renderSite" : ctx.filename === projectsHtml ? "renderProjectsPage" : null;
        if (!page && !isUniverse) return html;
        const render = await import(`${pathToFileURL(resolve(root, "src/site/render.js")).href}?t=${Date.now()}`);
        const content = JSON.parse(readFileSync(resolve(root, "src/site/content.json"), "utf8"));
        content.site.version = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")).version;
        if (isUniverse) {
          return html.replace("<!--PROJECT_GRID-->", render.renderProjectGrid(content)).replace("<!--PROJECT_MIN-->", render.renderProjectMin(content)).replace("<!--AWARDS-->", render.renderAwardList(content)).replace("<!--VERSION-->", `v${content.site.version}`);
        }
        const { head, body } = render[page](content);
        return html.replace("<!--SITE_HEAD-->", head).replace("<!--SITE_BODY-->", body);
      },
    },
    handleHotUpdate({ file, server }) {
      if (file.endsWith("content.json") || file.endsWith("render.js")) server.ws.send({ type: "full-reload" });
    },
  };
}

// The main page is the portfolio; the 3D journey is a second page at /universe/.
// Three.js is the bulk of the bundle, so it gets its own cached file.
export default defineConfig({
  plugins: [siteHtml()],
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      input: { main: mainHtml, projects: projectsHtml, universe: resolve(root, "universe/index.html") },
      output: { manualChunks: (id) => (id.includes("node_modules/three/") ? "three" : undefined) },
    },
  },
});
