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

function renderSkillGroup(g) {
  const items = g.items
    .map(
      (i) =>
        `<li><span class="skill-name">${esc(i.name)}</span><span class="skill-years">${i.years}+ yr${i.years > 1 ? "s" : ""}</span><span class="skill-bar" style="--w:${Math.min(100, Math.round((i.years / 6) * 100))}%"></span></li>`,
    )
    .join("");
  return `<div class="skill-group reveal"><h3>${esc(g.name)}</h3><ul>${items}</ul></div>`;
}

function renderProject(p) {
  const links = p.links.map((l) => `<a class="link-pill" href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join("");
  return `<li class="project reveal">
        <div class="project-head"><h3>${esc(p.name)}</h3><span class="chip">${esc(p.stat)}</span></div>
        <p>${esc(p.description)}</p>
        <ul class="tags">${p.tags.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
        <div class="project-links">${links}</div>
      </li>`;
}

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
        <a href="${esc(s.resume)}" target="_blank" rel="noopener">Résumé ↗</a>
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
      ${c.projects.items.map(renderProject).join("\n      ")}
          </ul>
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
            <p class="small">${esc(c.contact.recognition)}</p>
          </div>
        </div>
      </section>
    </main>

    <footer class="foot">
      <div class="wrap foot-inner">
        <span>© <span id="yr"></span> ${esc(s.name)}</span>
        <a href="${esc(s.universe)}">Enter the universe ↗</a>
      </div>
    </footer>`;

  return { head: renderHead(c), body };
}
