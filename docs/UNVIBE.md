# Unvibe (design guide, by Koladele Olaitan)

Saved for FREX v2. FREX overrides two points, as the person's brief allows:
- The logo red `#D92D3A` stays the brand colour (rule 7's cool-palette part does not apply to it), used with restraint per rule 11.
- The numbered CPR steps stay: they are a real sequence (rule 10).

---

## Instructions for the AI

You are designing or reviewing a website or app. Your job is to make it look like its own brand, finished to a high standard, and to remove every sign that it came out of an AI template. Follow the house rules below unless the person's brief explicitly overrides one. Order of authority: the person's brief > the 11 house rules > the design principles > the finish defaults.

Before you design anything:
1. Write one line that defines quality for this project. Use it to settle trade-offs.
2. List what the site must do and who visits it. Cut, merge and rename until every section has one job.
3. Pick the look from the subject, not from habit: faces, colours, density, corner radii, grid and motion personality.

## The 11 house rules

1. No pills with middots. No "Label · Label · Label" chips or badge rows joined with · or •.
2. No eyebrow text. No small uppercase, letter-spaced label above a heading. The heading stands on its own.
3. Creative in-text highlighting. Not just bold, a coloured word, a marker, underline or gradient text. Tie it to the project's idea (an annotation, a hand-drawn circle, a change of typeface). One idea per site, used sparingly.
4. No thick vertical borders (3–6px left border) on cards, quotes, alerts or list items.
5. Avoid unnecessary horizontal lines. Separate with space, type size and background changes. Keep a line only when it does a job: a table, a form field.
6. No common or grotesque fonts. Avoid Inter, Roboto, Poppins, Montserrat, Open Sans, Lato, Archivo, DM Sans, Manrope, Plus Jakarta Sans, Space Grotesk, any "Grotesk", Geist, Funnel, Instrument Serif, Playfair Display, Fraunces. Choose faces with character that suit the subject and say in one line why. Self-host, font-display: swap, preload the display face.
7. Cool palettes that pass WCAG. Avoid warm grounds and accents. Every text/background pair meets WCAG 2.2 AA: 4.5:1 body, 3:1 large text (24px+ or 18.66px+ bold), 3:1 UI parts and focus rings. Calculate, never eyeball.
8. No gradients (backgrounds, text, borders, glow blobs). Text over a photo gets a flat scrim or solid panel.
9. Subtle animation. 150–400ms, eased, moving 16px or less, opacity and transform only. No bouncing, no parallax, no endlessly pulsing dots. With prefers-reduced-motion: reduce, remove movement.
10. No decorative numbering (01 / 02 / 03). Real sequences may keep numbers.
11. Restrained primary colour. The brand colour marks the one action or idea that matters on the screen; most of the page is neutral.

Other tells to remove: template page layout (centred hero, two buttons, logo row, three icon cards, carousel, pricing table); emoji icons, sparkle icons for AI, glassmorphism, big soft shadows everywhere, rounded-2xl on every box; every card the same size in a 3-up grid; decoration with no job; purple-to-blue anything; dark mode with neon accents by default; copy tells ("Unlock", "Empower", "Seamless", "Elevate", "Supercharge", "Revolutionise", "In today's fast-paced world", "Whether you're X or Y", three-part slogans, em-dash stitched sentences, self-praise like "premium", "world-class", "cutting-edge").

## Design principles

Purpose (feel safe, understand, get the task done, then beauty). Wayfinding (where am I, what can I do, where can I go, how do I get back; aria-current; way back always visible). Navigation (nav goes to places, actions get buttons). Content (titled sections, useful 20% first, test longest title / 2 items / 200). Hierarchy (one visual anchor; squint test). Feedback (status, completion, warn before loss, errors next to the problem). Consistency (bold art direction, conventional controls). Affordance (clickable looks clickable). Craft (every value defensible; 404, empty states, footer, share image get the same care).

## Finish standard (as CSS tokens)

- Type: one rem scale; body 16px+ (17–18 better); nothing readable under 12px; line height body 1.45–1.5, headings 1.05–1.2, display 1.0; tight tracking on big sizes; max-width 65ch; text-wrap balance on headings, pretty on paragraphs; two weights per screen, two families max; tabular-nums for digits; real quotes.
- Spacing: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128, 160; inside-group smaller than between-group; 16px+ phone gutter; align to an edge, centre or grid.
- Colour: name by job (--text, --text-muted, --bg, --surface, --line, --accent, --danger); no raw hex in components; never meaning by colour alone; dark mode designed, raised surfaces lighter than base.
- Shape: about three radii (e.g. 8, 12, 20 plus pill) or square; nested corners concentric.
- Motion: purposeful only; hover/press 150–250ms, reveals 250–400ms, no overshoot; never block input.
- Controls/forms: 44×44px targets; pointer cursor; default/hover/pressed/focus-visible/disabled/loading states; visible focus ring on every background; labels above fields; correct type/inputmode/autocomplete; validate on blur; submitting button shows progress, keeps width, can't double-press.
- Copy: short, concrete, brand voice; buttons are verbs naming the result; no "Oops", "Click here", stray exclamation marks; sentence case.
- Images: one treatment; width/height or aspect-ratio; WebP/AVIF; one icon family, stroke matched to text.
- Finishing: favicon, theme-color, social share image, ::selection colour, styled :focus-visible, designed 404, reduced motion respected, no horizontal scroll at 390px.

## Audit mode

In order, findings as "where — rule — what to change":
1. Search code for linear-gradient|radial-gradient|background-clip: text, border-left: [3-9]px, `<hr` and border-bottom (judge each), text-transform: uppercase on small text, · or • in markup, rule-6 fonts, 01–09 in headings, animation … infinite, missing prefers-reduced-motion, transition: all, outline: none without :focus-visible, `<img>` without width/height.
2. List every text/background pair and compute contrast ratios.
3. Count where the primary colour is used; flag anything beyond the main action and the one highlight idea.
4. Check 390px and 1440px; squint test; does it look like this brand or a template?
5. Fix everything, then check again.

## Finish checklist

One visual anchor per screen; sizes and spaces from the scale; every pair passes AA (calculated); no gradients, eyebrows, middot pills, thick side borders, decorative numbers or stray lines; fonts not banned and explained; hover/pressed/focus states and pointer cursor everywhere; 44px targets; forms done properly; no layout shift; no horizontal scroll at 390px, readable at 200% zoom; reduced motion removes movement; no hype copy; 404, empty states and footer cared for; looks like its own brand.

When finished, report the one-line quality definition, fonts and why, colour tokens with contrast ratios, and what was removed or fixed.
