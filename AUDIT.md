# The Payment Universe — scene audit (2026-10-13)

Status: fixes applied 2026-10-13 (see section 6). Source of truth: `index.html` (cards), `src/main.js` (stops, labels, fades, bloom), `src/planets.js` (brightness values).

Journey order today: Hero galaxy → Mercury → Venus → **Earth** (card 01) → **Mars** (card 02) + asteroid belt → **Jupiter** (card 03) → **Saturn** (card 04) → Uranus → Neptune → Pluto + Kuiper belt → **black hole** (card 05).

---

## 1. Naming is inconsistent (three naming systems mixed)

| Scene item | 3D label | Card heading | What the label actually is |
|---|---|---|---|
| Hero galaxy | none | "The systems that payments run on." | n/a |
| Mercury / Venus | MERCURY / VENUS | none | astronomy name |
| Earth | **RAZORPAY** | 01 — Razorpay · Senior Frontend Engineer | employer (planet never named "Earth") |
| Mars | **PLATFORM** | 02 — Razorpay · Platform & Leadership | topic; card repeats "Razorpay" so 01 and 02 look like two companies |
| Asteroid belt | ASTEROID BELT | none | astronomy name |
| Jupiter | **UNIQODE** | 03 — Uniqode (Beaconstac) · Frontend Developer | employer |
| Saturn | **PROJECTS** | 04 — Projects | section name |
| Uranus / Neptune / Pluto / Kuiper | URANUS … KUIPER BELT | none | astronomy name |
| Black hole | none (hidden) | 05 — Let's talk | section name; nav calls it "Contact" |

Result: the five main planets are never named as planets, while the minor ones are. Visitors read "PLATFORM" and "RAZORPAY" as random tags.

Label styling is also three different treatments:

| Kind | Size behaviour | Look |
|---|---|---|
| Stop labels (RAZORPAY, PLATFORM, UNIQODE, PROJECTS) | shrink/grow with distance | bright glowing chip |
| Fly-by labels (MERCURY, VENUS, …) | shrink/grow, 0.55x | smaller chip |
| Belt labels (ASTEROID BELT, KUIPER BELT) | fixed screen size | dim grey chip, can be clipped by the screen edge |

Placement bug: stop labels are offset ±30 units from the planet's centre, not from its edge. After the planets were enlarged, "PLATFORM" floats in empty space beside Mars (your second screenshot) instead of sitting on it.

## 2. Structure / content placement

| # | Issue | Detail |
|---|---|---|
| 2.1 | No "Experience" section opener | After the hero, card 01 starts directly. The minimal résumé view has an "Experience" heading; the 3D journey has none. Cards 01–03 are the Experience section but nothing says so. |
| 2.2 | Nav doesn't match the journey | Nav: Work / Projects / Contact. There is no "Experience" link; "Work" jumps to card 01 and the cards are numbered 01–05 with no grouping. |
| 2.3 | Cards cover the planets | Planets are now centred behind the text cards, so half of each planet (and its label) is hidden or behind glass. Earlier layout put the planet on the opposite half. |
| 2.4 | Planets have no meaning in the story | Earth = Razorpay, Mars = Razorpay platform, Jupiter = Uniqode, Saturn = Projects is implied only by labels; nothing explains the mapping. |
| 2.5 | Inner planets appear with no card | Mercury, Venus, Uranus, Neptune, Pluto appear as unlabelled-by-purpose fly-bys; some show at the wrong moment (see 4.1). |

## 3. Brightness / colour is too strong

Bloom: strength 0.5 (0.42 mobile), radius 0.55, threshold 0.22. Planets are additive dust, so overlapping particles sum past 1.0 and bloom blows them out.

| Body | Brightness now | Symptom |
|---|---|---|
| Earth | 1.1 (+haze 0.8, clouds 0.6) | very bright blue-white globe |
| Mars | 1.1, saturation 1.4 | strong pink-red |
| Jupiter | 0.6, saturation 1.25 | lit limb still blows out white |
| Saturn / rings | 0.78 / 0.8 | near-white cream rings |
| Venus | 0.9, saturation 1.1, haze 0.7 | bright cream-gold |
| Uranus / Neptune | 0.85 / 0.9 | strong cyan / blue |
| Mercury / Pluto | 0.95 / 1.0 | fine individually |
| Moons | 0.75–1.1 (Io, Europa, Enceladus 1.1) | near-white specks, brighter than their planets |
| Orbit tracks | 0.4 | visible dotted lines |
| Black-hole disk | after last tone-down | still creates a hazy glow over its own shadow |
| Labels | glow brighter than the cards | compete with the text |

There is no global exposure control: every planet is tuned by hand, so changing one never matches the others.

## 4. Other defects spotted

| # | Issue | Detail |
|---|---|---|
| 4.1 | Venus clutter on the Earth screen | A beige dotted strip is visible at the left edge, behind card 01 (first screenshot). Its fade window overlaps stop 1. |
| 4.2 | Notch in Mars | A dark hole on Mars's limb in the second screenshot — probably the cursor hover effect, needs confirming. |
| 4.3 | Round up-arrow over "Minimal view" | Bottom-right of the first screenshot. Nothing in the site code makes it (searched `index.html`, `src/*.js`, `style.css`), so it's likely a browser or capture overlay. Needs a check in a normal browser. |
| 4.4 | Heavy load | Roughly 1.2 million particles are generated at page load (Jupiter alone about 360k, Saturn plus rings about 270k, galaxy 90k). Fine on a good GPU, risky on laptops and phones. Mobile uses lower density but is untested. |
| 4.5 | Everything since commit `7b046ae` is uncommitted | `main.js`, `planets.js`, new `blackhole.js`, new `public/planets/moon.jpg`. |
| 4.6 | Unverified items | Mobile layout, Mercury, Uranus, comets, and most moons have not been looked at on screen. |

## 5. Proposed fixes (in this order)

| Step | Fix | Decision needed from you |
|---|---|---|
| A | **One naming rule.** Recommended: every 3D label is the body's real name (EARTH, MARS, JUPITER, SATURN, MERCURY, … BLACK HOLE); employer / section names live only on the cards. | Pick: (1) astronomy names only on labels (recommended), (2) employer names only, (3) two-line chip "EARTH · RAZORPAY". |
| B | **"EXPERIENCE" opener** drawn as small grey particle text during the flight between hero and card 01. Same treatment for PROJECTS and CONTACT so all three sections match. | Confirm PROJECTS and CONTACT should get the same opener, and whether the nav should gain an "Experience" link. |
| C | **Label system**: one style, one size rule, anchored to the planet's limb, never clipped. | none |
| D | **Brightness pass**: one global exposure value, lower bloom, cap per-planet and moon brightness, dim orbit tracks and labels. | Target feel: "muted and cinematic" vs "still vivid". Default: muted. |
| E | **Layout**: decide where planets sit relative to cards. | Keep planets centred behind the cards (current), or move them to the free half, or crop them off one edge on purpose. |
| F | Fix Venus gating, check the Mars notch, and confirm the up-arrow in a normal browser. | none |
| G | Performance guard for laptops and phones (lower density tier, lazy-build far planets). | none |
| H | Commit everything. | OK to commit locally? |

## 6. Outcome of the fix pass

| Item | Result |
|---|---|
| 1 Naming | Every 3D label is now the body's real name (EARTH, MARS, JUPITER, SATURN, BLACK HOLE, plus the fly-bys and belts). Employer/section names live only on the cards. |
| 1 Label style/placement | One muted chip style, one screen-constant size, anchored on the visible part of each planet; belt labels fade with their belt; all label timing follows where the camera actually is. |
| 2.1 / 2.2 Experience opener + nav | Small grey dotted EXPERIENCE / PROJECTS / CONTACT lettering the camera flies past; nav "Work" renamed "Experience". |
| 2.3 Layout | Planets are large and deliberately cropped by the screen edge on the side opposite the text card. |
| 3 Brightness | One master exposure value for all dust planets and moons (0.68), dimmer orbit tracks, Saturn rings and black-hole disk, Jupiter lifted back up after looking dull. |
| 4.1 Venus clutter | Venus moved up-right and now fades out well before the Earth stop. Mercury and the outer fly-bys were re-placed so each is in view when the camera passes. |
| 4.4 Load | Jupiter built at 75% density. Nothing else changed. |
| 4.2 / 4.3 | Mars notch still unconfirmed (likely the cursor effect); the round up-arrow is not from the site code, check in a normal browser. |

## 7. Optimization pass (2026-10-13)

| Change | Effect |
|---|---|
| Planets/moons built only when the scroll is within ~1.3 stops, freed beyond ~2.4 | Page load builds 3 bodies instead of 10; peak graphics memory is a fraction; verified build/free/rebuild with no errors and a stable geometry count |
| Belt rocks and planet/moon animation skipped while hidden | No per-frame work for things not on screen |
| Adaptive quality: if frame time stays above ~26 ms, render resolution steps down (floor 0.75x) and the black hole uses a coarser trace | Weak GPUs degrade smoothly instead of stuttering |
| Low-end tier (phones, <=4 GB RAM, <=4 cores) renders planets at 70% particle density | Lighter on laptops and phones |
| Three.js split into its own cached file | App code is 55 kB (20 kB gzip); Three.js 566 kB (140 kB gzip) caches separately |
| Not done | Texture format conversion (about 100 kB saving), real-GPU frame-rate measurement |
