// Build-time renderer: content.json -> static HTML (page body, SEO head, JSON-LD). Runs in Node via the Vite plugin.

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const pad = (n) => String(n).padStart(2, "0");

function renderHead(c) {
  const s = c.site;
  const image = `${s.url}og-image.jpg`;
  const skillNames = [...new Set(c.skills.groups.flatMap((g) => g.items.map((i) => i.name)))].slice(0, 24);
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Person",
        "@id": `${s.url}#person`,
        name: s.name,
        url: s.url,
        image,
        jobTitle: s.role,
        worksFor: { "@type": "Organization", name: s.company },
        alumniOf: [{ "@type": "CollegeOrUniversity", name: "Bakhtiyarpur College of Engineering" }],
        knowsAbout: skillNames,
        sameAs: [s.linkedin, s.github],
      },
      {
        "@type": "WebSite",
        "@id": `${s.url}#website`,
        url: s.url,
        name: s.name,
        description: s.description,
        inLanguage: "en",
        publisher: { "@id": `${s.url}#person` },
      },
    ],
  };
  return `<title>${esc(s.title)}</title>
    <meta name="description" content="${esc(s.description)}" />
    <link rel="canonical" href="${esc(s.url)}" />
    <meta name="robots" content="index,follow,max-image-preview:large" />
    <meta name="author" content="${esc(s.name)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${esc(s.name)}" />
    <meta property="og:locale" content="en_US" />
    <meta property="og:url" content="${esc(s.url)}" />
    <meta property="og:title" content="${esc(s.title)}" />
    <meta property="og:description" content="${esc(s.description)}" />
    <meta property="og:image" content="${esc(image)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${esc(s.name)}, ${esc(s.role)}." />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(s.title)}" />
    <meta name="twitter:description" content="${esc(s.description)}" />
    <meta name="twitter:image" content="${esc(image)}" />
    <script type="application/ld+json">${JSON.stringify(ld)}</script>`;
}

function renderProof(item) {
  const value =
    item.text !== undefined
      ? `<span class="proof-text">${esc(item.text)}</span>`
      : `<span class="proof-num">${esc(item.prefix || "")}<span data-count="${item.value}">${item.value}</span>${esc(item.suffix || "")}</span>`;
  return `<div class="proof-item reveal"><dt>${value}</dt><dd><strong>${esc(item.label)}</strong><span>${esc(item.note)}</span></dd></div>`;
}

function renderRole(r) {
  const groups = r.groups
    .map(
      (g) => `<section class="group">
            <h4>${esc(g.name)}</h4>
            <ul>${g.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>
          </section>`,
    )
    .join("\n          ");
  return `<li class="role reveal">
        <div class="role-side">
          <span class="mark" aria-hidden="true">${esc(r.mark)}</span>
          <span class="dates">${esc(r.dates)}</span>
          ${r.current ? '<span class="badge">Current</span>' : ""}
        </div>
        <div class="role-main">
          <h3 class="role-company">${esc(r.company)}</h3>
          <p class="role-title">${esc(r.title)}</p>
          <p class="role-scope">${esc(r.scope)}</p>
          <div class="groups">
          ${groups}
          </div>
          ${r.highlight ? `<p class="highlight"><span aria-hidden="true">★</span> ${esc(r.highlight)}</p>` : ""}
          <ul class="tags">${r.tags.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
        </div>
      </li>`;
}

const skillTenure = (i) => (i.since ? `since ${i.since}` : `${i.years}+ yr${i.years > 1 ? "s" : ""}`);

function renderSkillGroup(g) {
  const items = g.items
    .map(
      (i) =>
        `<li><span class="skill-name">${esc(i.name)}</span><span class="skill-years">${skillTenure(i)}</span><span class="skill-bar" style="--w:${i.since ? 8 : Math.min(100, Math.round((i.years / 6) * 100))}%"></span></li>`,
    )
    .join("");
  return `<div class="skill-group reveal"><h3>${esc(g.name)}</h3><ul>${items}</ul></div>`;
}

const emo = (p) => (p.emoji ? `<span class="emo" aria-hidden="true">${p.emoji}</span>` : "");

function renderCover(p, hue) {
  if (p.image) {
    return `<div class="cover"><img src="${esc(p.image)}" alt="${esc(p.imageAlt || "")}" width="1200" height="667" loading="lazy" decoding="async" /></div>`;
  }
  return `<div class="cover cover-stat" style="--hue:${hue}" aria-hidden="true"><span class="cover-figure">${esc(p.figure)}</span><span class="cover-caption">${esc(p.figureLabel)}</span></div>`;
}

function renderProject(p, hue, detail = false) {
  const links = p.links
    .map((l) => `<a class="link-pill" href="${esc(l.href)}"${l.href.startsWith("/") ? "" : ' target="_blank" rel="noopener"'}>${esc(l.label)} ↗</a>`)
    .join("");
  return `<li class="project reveal">
        ${renderCover(p, hue)}
        <div class="project-body">
        <div class="project-head"><h3>${emo(p)}${esc(p.name)}</h3><span class="chip">${esc(p.stat)}</span></div>
        <p>${esc(p.description)}</p>
        ${detail && p.highlights ? `<ul class="highlights">${p.highlights.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>` : ""}
        <ul class="tags">${(detail && p.stack ? p.stack : p.tags).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
        ${links ? `<div class="project-links">${links}</div>` : ""}
        </div>
      </li>`;
}

function renderAwards(c, cls) {
  const items = c.contact.awards
    .map((a) => `<li class="award"><span class="award-star" aria-hidden="true">★</span><div><h3>${esc(a.title)}</h3><p class="award-ctx">${esc(a.context)}</p><p>${esc(a.text)}</p></div></li>`)
    .join("");
  return `<ul class="${cls}" aria-label="Recognition">${items}</ul>`;
}

const homeProjects = (c) => c.projects.groups.flatMap((g) => g.items.filter((i) => i.home).map((i) => ({ ...i, hue: g.hue })));

export function renderSite(c) {
  const s = c.site;
  const sections = [
    { id: "about", label: c.about.label },
    { id: "experience", label: c.experience.label },
    { id: "skills", label: c.skills.label },
    { id: "projects", label: c.projects.label },
    { id: "contact", label: c.contact.label },
  ];
  const num = (id) => pad(sections.findIndex((x) => x.id === id) + 1);
  const label = (id, text) => `<p class="label"><span>${num(id)}</span> — ${esc(text)}</p>`;

  const index = sections
    .map((x) => `<li><a href="#${x.id}"><span>${num(x.id)}</span>${esc(x.label)}</a></li>`)
    .join("");

  const body = `<a class="skip" href="#main">Skip to content</a>
    <header class="bar">
      <a class="mark-link" href="#top" aria-label="${esc(s.name)}, back to top"><span class="mark">${esc(s.initials)}</span><span class="bar-name">${esc(s.name)}</span></a>
      <nav class="bar-nav" aria-label="Primary">
        <a href="${esc(c.projects.allHref)}">Projects</a>
        <a class="nav-opt" href="${esc(s.resume)}" target="_blank" rel="noopener">Résumé ↗</a>
        <a href="${esc(s.universe)}">Universe ↗</a>
        <button id="index-btn" type="button" aria-haspopup="dialog" aria-expanded="false" aria-controls="index">Index</button>
      </nav>
    </header>

    <div id="index" class="index" role="dialog" aria-modal="true" aria-label="Section index" hidden>
      <button class="index-close" type="button" aria-label="Close index">Close ✕</button>
      <ol>${index}</ol>
    </div>

    <main id="main">
      <section id="top" class="hero">
        <canvas id="hero-canvas" aria-hidden="true"></canvas>
        <div class="hero-fade"></div>
        <div class="wrap hero-inner">
          <p class="kicker">${esc(c.hero.kicker)}</p>
          <h1>${c.hero.headlineLines.join(" ")}</h1>
          <p class="lede">${esc(c.hero.intro)}</p>
          <div class="cta">
            <a class="btn primary" href="${esc(c.hero.primaryCta.href)}">${esc(c.hero.primaryCta.label)} →</a>
            <a class="btn ghost" href="${esc(c.hero.secondaryCta.href)}">${esc(c.hero.secondaryCta.label)}</a>
          </div>
        </div>
        <a class="scroll-cue" href="#about"><span>Scroll</span></a>
      </section>

      <section id="about" class="section">
        <div class="wrap about">
          <div class="about-copy reveal">
            ${label("about", c.about.label)}
            <h2>${esc(c.about.heading)}</h2>
            ${c.about.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("\n            ")}
          </div>
          <dl class="proof">${c.about.proof.map(renderProof).join("")}</dl>
        </div>
      </section>

      <section id="experience" class="section">
        <div class="wrap">
          <div class="section-head reveal">
            ${label("experience", c.experience.label)}
            <h2>${esc(c.experience.heading)}</h2>
          </div>
          <ol class="timeline">
      ${c.experience.roles.map(renderRole).join("\n      ")}
          </ol>
        </div>
      </section>

      <section id="skills" class="section">
        <div class="wrap">
          <div class="section-head reveal">
            ${label("skills", c.skills.label)}
            <h2>${esc(c.skills.heading)}</h2>
            <p class="note">${esc(c.skills.note)}</p>
          </div>
          <div class="skills">${c.skills.groups.map(renderSkillGroup).join("")}</div>
        </div>
      </section>

      <section id="projects" class="section">
        <div class="wrap">
          <div class="section-head reveal">
            ${label("projects", c.projects.label)}
            <h2>${esc(c.projects.heading)}</h2>
          </div>
          <ul class="projects">
      ${homeProjects(c).map((p) => renderProject(p, p.hue)).join("\n      ")}
          </ul>
          <div class="more reveal"><a class="btn primary" href="${esc(c.projects.allHref)}">${esc(c.projects.allLabel)} →</a></div>
        </div>
      </section>

      <section id="contact" class="section contact">
        <div class="wrap">
          <div class="reveal">
            ${label("contact", c.contact.label)}
            <h2>${esc(c.contact.heading)}</h2>
            <p class="contact-body">${esc(c.contact.body)}</p>
            <div class="contact-links">
              <a class="btn primary" href="mailto:${esc(s.email)}">Email me →</a>
              <a class="btn ghost" href="${esc(s.linkedin)}" target="_blank" rel="noopener">LinkedIn ↗</a>
              <a class="btn ghost" href="${esc(s.github)}" target="_blank" rel="noopener">GitHub ↗</a>
              <a class="btn ghost" href="${esc(s.resume)}" target="_blank" rel="noopener">Résumé ↗</a>
            </div>
            <p class="small">${esc(c.contact.education)}</p>
            ${renderAwards(c, "awards")}
          </div>
        </div>
      </section>
    </main>

    <footer class="foot">
      <div class="wrap foot-inner">
        <span>© <span id="yr"></span> ${esc(s.name)} · <span class="ver">v${esc(s.version)}</span></span>
        <a href="${esc(s.universe)}">Enter the universe ↗</a>
      </div>
    </footer>`;

  return { head: renderHead(c), body };
}


export function renderProjectsPage(c) {
  const s = c.site;
  const P = c.projects;
  const url = `${s.url}projects/`;
  const title = `Projects | ${s.name}`;
  const description = `Products, tools and games built by ${s.name}: an interview-prep platform, a personal-finance suite, a design system, a handwriting-notes app, AI developer tools and a 3D browser game.`;
  const names = P.groups.flatMap((g) => g.items.map((i) => i.name));
  const ld = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${url}#page`,
    url,
    name: title,
    description,
    isPartOf: { "@id": `${s.url}#website` },
    about: { "@id": `${s.url}#person` },
    mainEntity: { "@type": "ItemList", itemListElement: names.map((n, k) => ({ "@type": "ListItem", position: k + 1, name: n })) },
  };
  const head = `<title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}" />
    <link rel="canonical" href="${esc(url)}" />
    <meta name="robots" content="index,follow,max-image-preview:large" />
    <meta name="author" content="${esc(s.name)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${esc(s.name)}" />
    <meta property="og:url" content="${esc(url)}" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:image" content="${esc(s.url)}og-image.jpg" />
    <meta name="twitter:card" content="summary_large_image" />
    <script type="application/ld+json">${JSON.stringify(ld)}</script>`;

  const groupNav = P.groups.map((g, k) => `<li><a href="#g${k}">${esc(g.name)}</a></li>`).join("");
  const groups = P.groups
    .map(
      (g, k) => `<section id="g${k}" class="section group-section">
        <div class="wrap">
          <div class="section-head reveal">
            <h2>${esc(g.name)}</h2>
            <p class="note">${esc(g.blurb)}</p>
          </div>
          <ul class="projects">
      ${g.items.map((p) => renderProject(p, g.hue, true)).join("\n      ")}
          </ul>
        </div>
      </section>`,
    )
    .join("\n      ");

  const body = `<a class="skip" href="#main">Skip to content</a>
    <header class="bar">
      <a class="mark-link" href="/" aria-label="${esc(s.name)}, portfolio home"><span class="mark">${esc(s.initials)}</span><span class="bar-name">${esc(s.name)}</span></a>
      <nav class="bar-nav" aria-label="Primary">
        <a href="/">Portfolio</a>
        <a class="nav-opt" href="${esc(s.resume)}" target="_blank" rel="noopener">Résumé ↗</a>
        <a href="${esc(s.universe)}">Universe ↗</a>
      </nav>
    </header>

    <main id="main">
      <section class="page-hero">
        <div class="wrap">
          <h1>${esc(P.pageHeading)}</h1>
          <p class="lede">${esc(P.pageIntro)}</p>
          <ul class="jump" aria-label="Project groups">${groupNav}</ul>
        </div>
      </section>
      ${groups}
      <section class="section contact">
        <div class="wrap reveal">
          <h2>Want to build something together?</h2>
          <p class="contact-body">${esc(c.contact.body)}</p>
          <div class="contact-links">
            <a class="btn primary" href="mailto:${esc(s.email)}">Email me →</a>
            <a class="btn ghost" href="${esc(s.linkedin)}" target="_blank" rel="noopener">LinkedIn ↗</a>
            <a class="btn ghost" href="/">Back to portfolio</a>
          </div>
          <p class="small">${esc(P.credits)}</p>
        </div>
      </section>
    </main>

    <footer class="foot">
      <div class="wrap foot-inner">
        <span>© <span id="yr"></span> ${esc(s.name)} · <span class="ver">v${esc(s.version)}</span></span>
        <a href="${esc(s.universe)}">Enter the universe ↗</a>
      </div>
    </footer>`;
  return { head, body };
}


const allProjects = (c) => c.projects.groups.flatMap((g) => g.items.filter((i) => !i.self).map((i) => ({ ...i, group: g.name })));

// Compact project grid for the 3D page's Projects card.
export function renderAwardList(c) {
  return renderAwards(c, "awards");
}

export function renderProjectGrid(c) {
  const items = allProjects(c);
  const tiles = items
    .map((p) => {
      const links = p.links
        .filter((l) => !l.href.startsWith("/"))
        .map((l) => `<a class="plink" href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`)
        .join("");
      return `<li class="ptile"><h3>${emo(p)}${esc(p.name)}</h3><p class="pdesc">${esc(p.description)}</p>${p.highlights ? `<ul class="phl">${p.highlights.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>` : ""}<p class="plabel">Tech stack</p><ul class="pstack">${(p.stack || p.tags).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>${links ? `<span class="plinks">${links}</span>` : ""}</li>`;
    })
    .join("\n            ");
  return `<ul class="pgrid">
            ${tiles}
          </ul>
          <p class="pgrid-note">${items.length} projects. <a href="${esc(c.projects.allHref)}">See details and screenshots ↗</a></p>`;
}

// Plain list for the 3D page's text-only "Minimal view".
export function renderProjectMin(c) {
  const rows = allProjects(c)
    .map((p) => {
      const links = p.links.filter((l) => !l.href.startsWith("/")).map((l) => `<a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join(" · ");
      return `<div class="m-job">
            <div class="m-job-head"><h3>${emo(p)}${esc(p.name)}</h3><span>${esc((p.stack || p.tags).join(" · "))}</span></div>
            <ul><li>${esc(p.description)}${links ? ` ${links}` : ""}</li>${(p.highlights || []).map((h) => `<li>${esc(h)}</li>`).join("")}</ul>
          </div>`;
    })
    .join("\n          ");
  return `<section class="m-sec">
          <h2>Projects</h2>
          ${rows}
        </section>`;
}
