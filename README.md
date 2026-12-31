# PICTALE

<p align="center">
  <strong>Every Pixel Tells a Story.</strong>
  <br />
  A Minecraft skin creation studio built for pixel artists, character designers, and creators.
</p>

<p align="center">
  <img alt="Project status" src="https://img.shields.io/badge/status-in%20development-8b7cf6?style=flat-square" />
  <img alt="Frontend" src="https://img.shields.io/badge/frontend-React%20%2B%20TypeScript-3178c6?style=flat-square" />
  <img alt="Build tool" src="https://img.shields.io/badge/build-Vite-646cff?style=flat-square" />
  <img alt="Platform" src="https://img.shields.io/badge/platform-web-20232a?style=flat-square" />
</p>

---

## What is Pictale?

**Pictale** is a browser-first workspace for creating and refining Minecraft skins. The goal is to bring pixel editing, skin-aware 3D previews, color workflows, shading styles, and guided AI-assisted generation into one focused creative tool.

Pictale is being developed around one idea:

> Creating a Minecraft skin should feel like designing a character—not fighting a tiny texture file.

The project is currently in its early foundation stage. Some capabilities described below are planned and are **not yet implemented**.

## Product vision

| Workspace | Purpose |
| --- | --- |
| **Skin Editor** | Draw and edit a skin on a precise pixel canvas. |
| **3D Preview** | Inspect the skin on a Minecraft character model. |
| **Color Studio** | Build palettes, color ramps, and coordinated shade sets. |
| **Style Engine** | Apply consistent shading rules and visual treatments. |
| **Image to Skin** | Turn a visual reference into a Minecraft-ready skin through a guided workflow. |
| **Project Library** | Organize skin projects, references, and reusable palettes. |

## Current build

### Available in the foundation

- [x] React + TypeScript + Vite application setup
- [x] Responsive editor workspace
- [x] 64 × 64 texture canvas
- [x] Brush and eraser tools
- [x] Bucket fill
- [x] Eyedropper
- [x] Color selection and hexadecimal input
- [x] Undo and redo
- [x] Classic / Slim configuration control
- [x] PNG texture export

### In development / planned

- [ ] Minecraft-accurate UV mapping and texture validation
- [ ] Real 3D character rendering with Classic and Slim geometry
- [ ] Base and outer-layer editing with transparency support
- [ ] Selection, copy/paste, symmetry, and advanced brush tools
- [ ] Palette management and color-ramp editor
- [ ] Style-aware shading pipeline
- [ ] Guided Image-to-Skin generation
- [ ] AI-assisted character analysis, UV mapping, and refinement
- [ ] Project and asset library

*The checklist reflects the project direction, not a release guarantee.*

## Shading & color direction

Pictale aims to support configurable shading workflows instead of applying a one-click filter that ignores the material and form of the character.

Planned style directions include:

- **Overshading** — richer shade separation and deeper contrast.
- **Hue shifting** — subtle hue movement across shadow and highlight ramps.
- **Pillow shading** — a softer, centered light treatment.
- **Hard / soft shading** — adjustable edge definition and transitions.
- **Light-source shading** — consistent highlights and shadows based on a selected light direction.
- **Hive-inspired palettes** — bright, clean, stylized color treatments.
- **Jappa-inspired palettes** — a more grounded, game-like color direction.

These are creative style targets, not claims of affiliation with or endorsement by any other studio or creator.

## Image-to-Skin workflow

The planned Image-to-Skin experience will use a guided configuration before generation.

| Setting | Example choices |
| --- | --- |
| Model | Classic / Slim |
| Shading | Overshading / Hue Shifting / Pillow / Custom |
| Outer layer | Enabled / Disabled |
| Detail | Low / Medium / High |
| Output | Minecraft skin PNG |

### Generation pipeline (planned)

1. **Reference analysis** — identify the character's key visual features.
2. **Feature planning** — determine clothing, hair, colors, accessories, and silhouette.
3. **Skin mapping** — translate the design to Minecraft's UV layout.
4. **Pixel construction** — build a clean, readable 64 × 64 texture.
5. **Style pass** — apply the selected palette and shading rules.
6. **Validation** — check dimensions, transparency, and mapping consistency.
7. **Preview & export** — inspect the result and export a skin PNG.

The pipeline must respect the selected model, preserve important design features, and avoid treating the reference as a flat image to be resized.

## Tech stack

| Area | Technology |
| --- | --- |
| Frontend | React + TypeScript |
| Build tooling | Vite |
| 2D editing | HTML Canvas |
| Icons | Lucide |
| 3D rendering | Three.js *(planned)* |
| AI service | Python + FastAPI *(planned)* |
| Source control | Git + GitHub |
| Frontend deployment target | Vercel |

The frontend is intended to remain useful without the AI service. AI inference will be a separate service rather than something that must run inside the frontend deployment.

## Run locally

### Requirements

- Node.js 20 or newer
- npm

### Setup

```bash
git clone https://github.com/onlyvel/Pictale.git
cd Pictale
npm install
npm run dev
```

Vite will print the local development URL in the terminal.

### Production build

```bash
npm run build
npm run preview
```

## Project structure

```text
Pictale/
├── .github/
│   └── workflows/
│       └── ci.yml
├── src/
│   ├── App.tsx
│   ├── main.tsx
│   └── styles.css
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

This structure represents the current foundation and will evolve as editor, rendering, and generation modules are added.

## Design & engineering principles

1. **Pixel accuracy first** — skin textures must follow Minecraft's actual UV layout.
2. **Model-aware output** — Classic and Slim need correct geometry and mapping, not just a different label.
3. **Layer integrity** — base and outer layers must remain distinct, with transparency preserved.
4. **Consistent lighting** — shading styles should use intentional light, shadow, and palette rules.
5. **Readable pixels** — details should remain clear at Minecraft skin scale.
6. **Non-destructive workflow** — editing operations should support undo and preserve the source where practical.
7. **AI as an assistant** — generated results should be editable, inspectable, and exportable.
8. **Frontend independence** — core editing should work even when AI services are unavailable.

## Roadmap

- [x] Phase 01 — Application foundation
- [ ] Phase 02 — Core skin editor
- [ ] Phase 03 — Accurate UV system and 3D renderer
- [ ] Phase 04 — Advanced editing tools and layers
- [ ] Phase 05 — Color Studio
- [ ] Phase 06 — Shading and style engine
- [ ] Phase 07 — Image-to-Skin generation
- [ ] Phase 08 — AI mapping and refinement
- [ ] Phase 09 — Project library, optimization, and QA
- [ ] Phase 10 — Public release

## Contributing

Pictale is in active early development. Bug reports, thoughtful feature ideas, and code contributions are welcome.

Before opening a pull request:

1. Keep changes focused and explain the reason for them.
2. Run `npm run build`.
3. Update documentation when behavior or setup changes.
4. Avoid describing planned functionality as already available.

## License

A license has not been selected yet. Until one is added to this repository, all rights are reserved by default. Please do not assume the code is open for reuse or redistribution.

---

<p align="center">
  <strong>PICTALE</strong><br />
  Every Pixel Tells a Story.
</p>
