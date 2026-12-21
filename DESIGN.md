---
name: Traveless
description: "Cuaderno de viaje: cuenta móvil para el lago Titicaca."
colors:
  "ink": "#172f56"
  "accent": "#b53631"
  "accent-hover": "#922924"
  "carbon": "#554479"
  "muted": "#52617a"
  "paper": "#ffffff"
  "ground": "#edf0f5"
  "wash": "#f4f6fa"
  "line": "#c7cfdb"
  "field-border": "#8997ad"
typography:
  "display":
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "clamp(4.5rem, 7.7vw, 7rem)"
    fontWeight: 600
    lineHeight: 0.95
    letterSpacing: "-.02em"
  "headline":
    fontFamily: "Barlow Condensed, Arial Narrow, sans-serif"
    fontSize: "2.4rem"
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: "-.02em"
  "body":
    fontFamily: "Segoe UI, Arial, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.7
  "label":
    fontFamily: "Segoe UI, Arial, sans-serif"
    fontSize: ".9375rem"
    fontWeight: 600
rounded:
  "field": "5px"
  "control": "6px"
  "sheet": "0"
spacing:
  "8": "8px"
  "12": "12px"
  "16": "16px"
  "20": "20px"
  "24": "24px"
  "28": "28px"
  "32": "32px"
  "40": "40px"
  "48": "48px"
  "56": "56px"
components:
  "button-primary":
    backgroundColor: "{colors.accent}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    padding: "13px 20px"
    height: "48px"
  "button-primary-hover":
    backgroundColor: "{colors.accent-hover}"
  "button-secondary":
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "13px 20px"
  "input":
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "12px"
  "travel-sheet":
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sheet}"
---

# Design System: Traveless

## Overview

**Creative North Star: "Cuaderno de viaje"**

Cuaderno de viaje turns account screens into clear paper leaves: navy ink establishes identity, red directs action, and dashed seams open supporting details. A large typographic cover and square sheets carry the printed travel-document character without suggesting an issued ticket.

The system is calm, direct and mobile-first. Condensed headings recall printed travel documents while native controls keep account tasks familiar. Spanish copy names what works today and what remains in preparation.

**Key Characteristics:**

- White paper and navy ink with restrained red actions.
- Condensed headings paired with system sans controls.
- Flat sheets, thin rules and a functional dashed seam.
- Native forms and disclosure; clear status and keyboard focus.

## Colors

### Primary
Navy ink carries titles, navigation, body text and the cover. Travel red carries primary actions and keyboard focus; its darker variant marks hover.

### Secondary
Carbon violet marks account values and availability labels. Status meaning is also written in text.

### Neutral
White paper sits on a cool gray ground. A pale wash groups supporting advice and notices. Muted slate carries secondary prose; fine gray rules organize the sheets. Field borders use a stronger slate stroke.

**The Action Ink Rule.** Red identifies interaction and attention; navy establishes the reading structure.

## Typography

Barlow Condensed Semibold is served locally from `public/fonts/BarlowCondensed-SemiBold.ttf`, with its SIL Open Font License in `public/fonts/OFL-BarlowCondensed.txt`. The display stack falls back to Arial Narrow and sans-serif. Segoe UI, Arial and sans-serif handle body copy and controls. No remote font request is needed.

The cover uses the display token; ordinary section headings use headline. Access and account titles are larger (3.3rem), then reduce on mobile (2.75rem). The cover scales on mobile (clamp(3.6rem, 15vw, 5.5rem)); its compact line height gives the opening page its editorial character. Supporting navy-leaf headings use (3.6rem), reducing to (2.8rem) on mobile. Paragraphs have a maximum measure (68ch); cover copy uses (28ch), then (30ch) on mobile. Labels retain sentence case.

**The Printed Heading Rule.** Condensed type belongs to headings, the wordmark and legends; account values and controls remain easy-reading system sans.

## Layout

The shared wrapper is capped (1120px), with desktop side space (32px each). The home sheet uses two tracks (1.45fr / 1fr), with a wide navy cover and a white entry leaf. Access and account use (1.2fr / 1fr), with content padding (48px) and a navy supporting leaf padded (64px 40px 48px). The home entry uses (40px); the cover uses (48px 40px 28px) and a minimum height (570px). Below the cover, a two-track introduction and step sequence use (1fr / 2fr).

At the mobile breakpoint (max-width: 720px), sheets become one column and outer space shrinks (16px each). Content uses (28px 24px), and the supporting leaf uses (32px 24px). The cover loses its minimum height and uses (28px 24px 24px). The access form precedes advice in source order; the supporting leaf receives a horizontal dashed divider. The introduction, three-step list and footer also stack. Controls have a minimum height (48px); long account values wrap.

## Elevation & Depth

The implementation uses no shadows. Paper, pale wash and navy fill create depth through contrast; borders and seams express grouping without floating panels.

**The Paper Layer Rule.** Use a change of surface or a thin rule to establish hierarchy in this system.

## Shapes

The implemented home, access and account sheets have square outer corners and clipped contents. Controls and notices use smaller corners, fields slightly smaller again. Solid rules separate ordinary records; dashed rules mark transitions between related leaves or account capabilities. There are no ticket notches, barcode graphics or decorative chips.

## Components

### Buttons
Confident, readable actions: primary red with white type, secondary transparent with navy type and a fine border. Secondary hover uses pale wash and a navy border. Color transitions run (180ms ease-out). Keyboard focus has a red outline (3px) with an offset (4px). Disabled buttons lower opacity (.55). Submitting forms disable the submit buttons, expose `aria-busy`, and show “Un momento…”. Reduced-motion preference removes transitions.

### Cards / Containers
The travel sheet is the principal container, joining a content leaf with a cover or supporting leaf. It uses a fine solid outline (1px), white paper and no shadow. The home cover and supporting access/account leaves use navy fill, pale blue copy and subdued blue rules. Notices use pale wash. These three surfaces implement square sheets; the home sheet uses borders on its white entry leaf rather than a full outer outline.

### Inputs / Fields
Native labeled input and select controls use white fill, slate borders (1px), full available width and generous padding. Disabled fields use gray ground. Browser validation and keyboard behavior remain native. Status notices use a pale wash; alert borders use red. Messages explain the outcome in words.

### Navigation
A compact text wordmark and two ordinary links remain visible on desktop and mobile. Links receive underline on hover and the shared focus outline. A skip link becomes visible on focus. There is no fabricated active state or hamburger menu.

### Confirmation leaf
Native details/summary opens a code-confirmation form under a dashed seam. The expanded summary becomes darker red and semibold. It works with keyboard controls without a custom accordion dependency.

### Profile rows
A definition list shows email and role. Fine top rules separate records; labels are muted and values use carbon violet at (1.125rem). The support identifier is inside a native disclosure below the profile. Administrative role fields appear below the account sheet only when the existing authorization permits them.

## Do's and Don'ts

### Do

- Do use condensed type for headings and system sans for controls.
- Do keep mobile account forms before supplementary advice.
- Do distinguish current account screens, future reservation screens and fictitious prototype payments clearly.
- Do preserve native form semantics, visible focus and reduced motion.

### Don't

- Don't present decorative ticket details as real bookings or availability.
- Don't invent prices, departures, reviews or payment functionality.
- Don't use photographs, gradients or elevated card shadows to replace this chosen paper world.
