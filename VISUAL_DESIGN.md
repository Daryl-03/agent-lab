# Visual Design: Glimmer Hollow

**Concept-Derived Visual Tags**: `render-ink-and-glow`, `geometry-storybook-silhouette`, `lighting-lantern-light`, `background-living-parallax`

## 1. Visual Concept

> **A lantern-lit storybook hollow, drawn in ink and glow.**

Pip is a chibi ember-fox carrying the hollow's last light. Her signature is
not her body alone — it is the **wisp companion** that orbits her head and
the warm lantern-light it throws on the world around her. Every level is
the same ink-outlined storybook world, re-lit for a different hour:
golden meadow, ember dusk, crystal night. Warm light (Pip, motes, goal)
always reads against a cooler, darker world; danger is always dull,
spiky, or desaturated until it bites.

## 2. Color Palette

| Role | Color | Hex | Usage |
| :---- | :---- | :---- | :---- |
| Ink | Deep plum ink | `#241536` | All outlines, shadows, foreground silhouettes |
| Hero light | Ember gold | `#ffd166` | Pip's lantern, wisp, motes, score floaters |
| Hero accent | Ember orange | `#ff8a3d` | Pip's fur, dash energy, warm highlights |
| Safe / calm | Lantern teal | `#2ec4b6` | Checkpoints, platforms, dash readiness, heart pickups' halo |
| Danger | Thorn / ember red | `#ff5d6c` | Spikes, hurt flash, enemy eyes, game-over accents |
| Reward rose | Rose pink | `#ff6b9d` | Hearts, flowers, goal arch trim |

Level palettes re-light the same roles, never replace them:

| Level | Sky | World | Signature |
| :---- | :---- | :---- | :---- |
| 1 · Dawn Meadow | Peach-gold dawn `#ffb86b → #fff3c4` | Grass green / warm soil | Wildflowers, pollen, pines, sun |
| 2 · Ember Cliffs | Plum dusk `#2b1a4d → #ff8a3d` | Charred plum rock, ember cracks | Ash, ember glow, volcano spires |
| 3 · Crystal Night | Deep indigo `#050b2e → #2b4a9e` | Crystal indigo rock | Aurora, starfall, glowing crystals, snow-sparkle |

## 3. Object Rendering Specifications

Shared rules: 2–3 px ink outlines, cel shading (dark underside, light
top rim), squash & stretch on every animated thing, glow only on light
sources. Nothing is drawn outside its collision box by more than a few
pixels of non-interactive decoration (grass tufts, roots).

- **Pip**: big ears, cream muzzle/belly, teal scarf that streams with
  velocity, wisp companion orbiting her head (its glow pools on the
  ground under her). Blinks; ears twitch; tail wags; squashes on land,
  stretches on jump, leans into dashes. Shadow is cast on the first
  solid surface below her.
- **Moss Grub** (walker): slug body, stalk eyes, leaf-shell on its back,
  wobble walk. **Bramble Urchin** (spiky): dark plum ball of rotating
  thorns with one angry eye — visually "never stomp me". **Dusk Moth**
  (flyer): violet moth, glowing antennae, flapping wings, teal dust.
- **Motes**: glowing light-seeds — a gold diamond core, a halo, and a
  small orbiting spark. **Hearts**: rose heart-lanterns with a halo.
- **Checkpoint**: a lantern post — grey and dim until touched, then its
  lamp burns teal and a halo pulses. **Goal**: a great lantern arch —
  two posts, a glowing arch, a light pillar and a floating ember.
- **Tiles**: top surface is the level's material (grass / ember crust /
  crystal facet); body is stratified with seeded speckles; exposed
  undersides taper into rock points. One-ways are hanging vine platforms
  with leaves. Spikes are thorns (meadow), obsidian ember spikes
  (cliffs), and crystal shards (night). Moving platforms are floating
  islets with crystal roots.

## 4. Background & Environment

Four parallax layers behind the playfield: sky gradient + celestial body
(sun / ember moon / pale moon), stars or aurora or ember haze, two
rolling ridge layers, and level silhouettes (pines / volcano spires /
crystals). A fifth layer of foreground blades and shards scrolls faster
than the world at the bottom edge. Ambient particles belong to the
level: pollen (1), ash and embers (2), snow-sparkle (3). A vignette and
a soft lantern-light pool around Pip finish the frame.

## 5. Feedback Effects

| Event | Visual Response | Tag Reference |
| :---- | :---- | :---- |
| Jump / double-jump | Dust puff, ring of sparks, stretch | `motionviz-elastic-deformation` |
| Land hard | Squash, dust burst | `motionviz-elastic-deformation` |
| Run | Footstep puffs, scarf streams, tail wags | — |
| Air dash | Ghost afterimages, teal streak particles, lean pose | `motionviz-afterimage-trail` |
| Collect mote | Halo burst, `+25` floater, glow pulse | `lighting-additive-glow` |
| Collect heart | Rose burst, `+♥` floater | — |
| Checkpoint | Lantern lights, halo, `Checkpoint!` floater | — |
| Stomp | Fragment burst, shake, rebound stretch | `motionviz-impact-ripple` |
| Hurt | Red flash frame, shake, blink invulnerability | — |
| Goal | 40-particle celebration, light pillar, banner | — |
| Level start | Non-blocking title banner fades in over 2.2 s | — |

## 6. Relationship with Visual Tags

- `render-ink-and-glow`: every shape gets an ink outline; only light
  sources glow, so glow always means "this matters".
- `geometry-storybook-silhouette`: big simple silhouettes (fox ears,
  moth wings, arch gate) readable at a glance, details inside them.
- `lighting-lantern-light`: Pip's wisp is the one warm light in cool
  worlds; the vignette keeps the eye on her.
- `background-living-parallax`: ridges, silhouettes, ambient particles
  and foreground blades all drift, so the world breathes while idle.

## 7. AI-Generated Look Suppression Rules

### 7.1 Visual Hierarchy Rules

- Protagonist: the only warm-orange, ink-outlined, glowing figure; the
  wisp's light pool marks her position even in peripheral vision.
- Threat: dull plum/green, spiky or stalk-eyed, never glowing gold.
- Reward: always gold and glowing; hearts are the only rose glow.
- 2-second recognition check: a still frame shows Pip (warm + glow),
  a danger (dark + spikes/eyes), and a reward (gold diamond) without
  any HUD text.

### 7.2 Limits on Familiar Template Symbols

- Adopted familiar elements (max 2): heart pickups, diamond collectibles.
- Replaced unique element: the goal is a lantern arch (not a flag/door),
  the checkpoint is a lantern post (not a flag), and Pip's identity is
  the orbiting wisp (not a hat or weapon).

### 7.3 UI-Independent Feedback

| Event | Non-UI visual response | Intensity (Low/Med/High) |
| :---- | :--------------------- | :----------------------- |
| Score | Gold halo burst + rising floater | Med |
| Damage | Red full-frame flash + shake + blink | High |
| Near miss | Dash afterimages + streak particles | Med |
| Checkpoint | Lantern lights + halo pulse | Med |
| Goal | Light pillar + celebration burst | High |

### 7.4 Composition and Gaze Guidance

- Initial focal point: Pip's wisp glow, centre of the opening frame.
- Visual flow: sky → ridges → playfield → foreground blades; light
  sources (motes, goal) pull the eye rightward along the level.
- Anti-center-clutter implementation: background texture stays low
  contrast and low saturation; only hero, danger and reward get
  saturated colour or glow.

## 8. Preservation Contract

No gameplay change: physics constants, collision, level layout, scoring,
enemy behaviour, input bindings, audio and flow are untouched. Visual
state (intro banner, flash, squash timers) is display-only and never
feeds back into update logic. `levels.js` only gains presentation fields
(`theme`, palette extensions, ambient kind); every layout array is
byte-identical. Runtime-readable contract: `GlimmerDebug.visualContract()`
exposes palette roles and per-level themes for probes.
