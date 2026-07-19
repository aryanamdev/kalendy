---
name: Appointment OS
description: An AI-first system of record for appointment-based businesses — calm, precise, trustworthy.
colors:
  deep-sage: "oklch(0.45 0.13 155)"
  deep-sage-dark: "oklch(0.72 0.15 155)"
  on-sage: "oklch(0.985 0 0)"
  canvas: "oklch(1 0 0)"
  canvas-dark: "oklch(0.145 0 0)"
  ink: "oklch(0.145 0 0)"
  ink-dark: "oklch(0.985 0 0)"
  surface-muted: "oklch(0.97 0 0)"
  surface-muted-dark: "oklch(0.269 0 0)"
  ink-muted: "oklch(0.556 0 0)"
  ink-muted-dark: "oklch(0.708 0 0)"
  hairline: "oklch(0.922 0 0)"
  hairline-dark: "oklch(1 0 0 / 10%)"
  alert: "oklch(0.577 0.245 27.325)"
  alert-dark: "oklch(0.704 0.191 22.216)"
typography:
  headline:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(1.25rem, 1.1rem + 0.5vw, 1.5rem)"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 500
    lineHeight: 1.375
    letterSpacing: "normal"
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "normal"
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  2xl: "18px"
  4xl: "26px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.deep-sage}"
    textColor: "{colors.on-sage}"
    rounded: "{rounded.lg}"
    padding: "0 10px"
    height: "32px"
  button-primary-hover:
    backgroundColor: "color-mix(in oklch, {colors.deep-sage} 80%, transparent)"
    textColor: "{colors.on-sage}"
  button-outline:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "0 10px"
    height: "32px"
  card:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    padding: "16px"
  input:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "4px 10px"
    height: "32px"
  badge-default:
    backgroundColor: "{colors.deep-sage}"
    textColor: "{colors.on-sage}"
    rounded: "{rounded.4xl}"
    padding: "2px 8px"
    height: "20px"
---

# Design System: Appointment OS

## 1. Overview

**Creative North Star: "The Ledger"**

Appointment OS is a system of record, and it looks like one. Every screen exists to help an Owner or a Staff member see something true and act on it fast — scheduling, staff, services, customers, billing — so the interface gets out of the way of the data rather than performing on top of it. The palette is almost entirely neutral, with one deliberate accent (Deep Sage) doing all the work of hierarchy, confirmation, and call-to-action. Surfaces stay flat at rest — a hairline ring, not a shadow — because a ledger doesn't need to convince you it's important; it just needs to be legible. Depth is reserved for the moments something is genuinely floating above the page: a menu, a dialog, a popover.

This system explicitly rejects the bloated-enterprise-SaaS trap: no dense chrome, no decorative toolbars, no jargon-heavy visual weight standing in for actual information architecture. Precision reads as confidence here, not as coldness — every control is exact and unhurried, sized for a person doing this task fifty times a day, not for a screenshot.

**Key Characteristics:**

- One accent color (Deep Sage), used sparingly and consistently for primary actions and active state
- Flat, ring-bordered surfaces at rest; shadow appears only on transient overlays
- A single type family (Geist) carrying the whole hierarchy through weight and size, not multiple fonts
- No true "display" scale — the largest text in the system is a page headline, never a marketing hero
- Fully rounded pills for status/badges; a tighter, shared radius scale for everything load-bearing (buttons, inputs, cards)

## 2. Colors

Deep Sage carries the entire non-neutral part of the palette — everything else is finely graded neutral gray, tinted only by being pure OKLCH gray (chroma 0), which is what keeps the system reading as precise rather than warm or "designed."

### Primary

- **Deep Sage** (`oklch(0.45 0.13 155)`, dark mode `oklch(0.72 0.15 155)`): primary buttons, active nav state, focus rings, links, badge defaults, chart accent. Used deliberately and rarely — see the One Accent Rule below.
- **On Sage** (`oklch(0.985 0 0)`): text/icon color placed on top of Deep Sage fills.

### Neutral

- **Canvas** (`oklch(1 0 0)`, dark `oklch(0.145 0 0)`): page and card background.
- **Ink** (`oklch(0.145 0 0)`, dark `oklch(0.985 0 0)`): primary text color.
- **Surface Muted** (`oklch(0.97 0 0)`, dark `oklch(0.269 0 0)`): secondary surfaces, muted backgrounds, hover fills, card footers.
- **Ink Muted** (`oklch(0.556 0 0)`, dark `oklch(0.708 0 0)`): secondary text — descriptions, hints, timestamps, placeholder text.
- **Hairline** (`oklch(0.922 0 0)`, dark `oklch(1 0 0 / 10%)`): the only border weight in the system — 1px, everywhere.

### State

- **Alert** (`oklch(0.577 0.245 27.325)`, dark `oklch(0.704 0.191 22.216)`): destructive actions and error states only. Never decorative, never used for emphasis.

### Named Rules

**The One Accent Rule.** Deep Sage is the only saturated color in the system. It marks exactly one thing per screen: the primary action, or the currently-active state. If two elements on the same screen both reach for Deep Sage, one of them is wrong.

**The No-Warm-Neutral Rule.** Neutrals are chroma-0 OKLCH gray, not warm-tinted. This system is precise, not cozy — resist the pull toward cream/sand backgrounds "for warmth."

## 3. Typography

**Body Font:** Geist (with `ui-sans-serif, system-ui, sans-serif` fallback)
**Label/Mono Font:** Geist Mono, reserved for numeric/tabular contexts (prices, IDs, timestamps) where digit alignment matters

**Character:** One family carries the whole hierarchy through weight and size, not through pairing — deliberate, since a second typeface would read as decoration in a system this restrained.

### Hierarchy

- **Headline** (600, `clamp(1.25rem, 1.1rem + 0.5vw, 1.5rem)`, 1.2, -0.02em): page titles only (`PageHeader`). One per screen.
- **Title** (500, 1rem, 1.375): card titles, section headers within a page.
- **Body** (400, 0.875rem, 1.5): the default weight for almost everything — table cells, form labels' associated values, list content. Line length in prose blocks (notes, descriptions) caps at 65–75ch.
- **Label** (500, 0.75rem, 1.4): field hints, descriptions, badge text, timestamps.

There is no Display tier. Nothing in this product is a hero; the Headline tier is the ceiling.

### Named Rules

**The No-Hero Rule.** If a piece of text would only make sense at Display size, it belongs on a marketing site, not here. Cap out at Headline.

## 4. Elevation

Grounded, lifts only when floating. Surfaces that sit in the page's normal flow — cards, panels, table rows — stay flat, distinguished only by a 1px hairline ring, never a shadow. Shadow is reserved strictly for content that is genuinely floating above the page in its own stacking context: dropdown menus, popovers, select listboxes, and sheets. That distinction is the whole point — a shadow on a resting card would claim an urgency the content doesn't have.

### Shadow Vocabulary

- **Overlay-low** (`shadow-md`): dropdown menus, popovers, select listboxes.
- **Overlay-high** (`shadow-lg`): sheets, larger floating menus.

### Named Rules

**The Floating-Only Rule.** Shadow exists exclusively on elements in a portal/overlay layer (menu, popover, dialog, sheet). A shadow anywhere else in the system is a bug, not a style choice.

## 5. Components

Every interactive control is exact and unhurried: a tight height scale (24 / 28 / 32 / 36px), a single shared corner radius, and state changes limited to color and a 1px translate on press — no bounce, no scale, no flourish.

### Buttons

- **Shape:** `rounded-lg` (10px). Icon-only and compact sizes tighten to `rounded-md`-equivalent (8-12px) to stay proportional at smaller heights.
- **Primary:** Deep Sage fill, On Sage text, height 32px (default), padding 10px horizontal.
- **Hover / Focus:** primary hovers to 80% opacity of Deep Sage; all variants get a 3px Deep-Sage-tinted focus ring on `:focus-visible`; pressed state nudges 1px down instead of scaling.
- **Outline / Secondary / Ghost / Destructive / Link:** Outline uses a hairline border on Canvas; Secondary uses Surface Muted; Ghost is borderless until hover; Destructive uses Alert at 10% fill (not a solid red button — deliberately quiet for a rarely-desired action); Link is Deep Sage text with underline-on-hover only.

### Chips / Badges

- **Style:** fully rounded (`rounded-4xl`, effectively a pill at 20px height), Deep Sage fill + On Sage text by default; Secondary, Destructive, Outline, and Ghost variants mirror the button palette at badge scale.
- **State:** badges are static status markers, not interactive controls — no hover state on the default variant, hover only applies when a badge wraps a link.

### Cards / Containers

- **Corner Style:** `rounded-xl` (14px).
- **Background:** Canvas, with a `ring-1` hairline border — never a shadow at rest.
- **Shadow Strategy:** none (see Elevation). A card never lifts.
- **Internal Padding:** 16px default, 12px in the compact (`size="sm"`) variant.

### Inputs / Fields

- **Style:** transparent background, 1px hairline border, `rounded-lg`, height 32px, 10px horizontal padding.
- **Focus:** border shifts to Deep-Sage-tinted ring color, 3px focus ring appears — no glow, no scale.
- **Error / Disabled:** invalid state swaps the border and ring to Alert; disabled drops to 50% opacity with `cursor-not-allowed`.

### Navigation

- **Style:** left sidebar, icon + label per item, permission-gated (an item simply doesn't render if the signed-in role lacks the permission — no disabled/greyed-out nav items). Active item takes Deep Sage as an accent (icon or indicator), not a filled background block.

## 6. Do's and Don'ts

### Do:

- **Do** use Deep Sage for exactly one thing per screen: the primary action or the active state.
- **Do** keep resting surfaces flat with a 1px hairline ring; reserve shadow for overlays that are genuinely floating (menus, popovers, dialogs, sheets).
- **Do** use chroma-0 neutral gray for all non-accent surfaces and text.
- **Do** cap prose line length at 65–75ch and use `text-wrap: pretty` for longer note/description text.
- **Do** size destructive actions quietly (Alert at 10% fill), not as a loud solid-red button.

### Don't:

- **Don't** build a bloated, jargon-heavy enterprise SaaS dashboard — no dense toolbars, no decorative chrome standing in for real information architecture.
- **Don't** introduce a second accent color. If something needs to stand out, it competes with Deep Sage for attention — resolve that with layout or type weight instead.
- **Don't** warm-tint the neutrals (no cream/sand/parchment backgrounds "for warmth" — this system's warmth comes from clarity, not color).
- **Don't** put a shadow on anything that sits in normal page flow (cards, table rows, static panels).
- **Don't** introduce a Display-scale headline anywhere — nothing in this product is a marketing hero.
- **Don't** pair Geist with a second typeface; the hierarchy is carried by weight and size alone.
