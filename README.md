<!--
  PICTALE — README
  Keep this document honest: distinguish shipped functionality from roadmap items.
-->

<div align="center">

# P I C T A L E

### Every Pixel Tells a Story.

![PICTALE visual identity — dark purple pixel-art skin studio concept](docs/assets/pictale-hero.svg)

**A dedicated creative workspace for Minecraft skin design.**

[Explore the project](https://github.com/onlyvel/Pictale) · [Report an issue](https://github.com/onlyvel/Pictale/issues) · [Request a feature](https://github.com/onlyvel/Pictale/issues)

<br />

![Status](https://img.shields.io/badge/PROJECT-IN%20DEVELOPMENT-8B7CF6?style=for-the-badge)
![Version](https://img.shields.io/badge/VERSION-0.1.0-25252B?style=for-the-badge)
![Platform](https://img.shields.io/badge/PLATFORM-WEB-25252B?style=for-the-badge)
![TypeScript](https://img.shields.io/badge/TYPESCRIPT-5.7-3178C6?style=for-the-badge)

</div>

---

## The idea

Minecraft skins are tiny canvases with a lot of personality packed into every pixel. Pictale is being built to make that creative process more intentional, expressive, and accessible.

**Pictale is a browser-first Minecraft skin studio** bringing together a pixel editor, skin-aware preview, palette design, shading workflows, and an AI-assisted image-to-skin pipeline.

It is not intended to be another generic image editor with a 64 × 64 canvas. Its tools and future workflows are designed around the constraints of Minecraft skins: UV layout, model geometry, transparency, pixel readability, and the relationship between a character's design and its texture.

<div align="center">

**DRAW. COLOR. SHADE. PREVIEW. CREATE.**

</div>

## At a glance

| | |
| --- | --- |
| **Project** | Pictale |
| **Category** | Minecraft skin creation studio |
| **Platform** | Web-first |
| **Current stage** | Foundation / early development |
| **Current version** | 0.1.0 |
| **Frontend** | React, TypeScript, Vite |
| **Rendering direction** | Canvas 2D + Three.js |
| **AI direction** | Separate Python service |
| **Repository** | [onlyvel/Pictale](https://github.com/onlyvel/Pictale) |

## Product map

Pictale is organized around creative workflows—not a collection of disconnected tools.

### 01 — Skin Editor

The core workspace for pixel-level creation.

- Pixel-precise 64 × 64 texture editing
- Brush, eraser, fill, and color sampling
- Palette selection and hexadecimal color input
- Undo and redo
- PNG texture export
- Face-level UV mapping across six body parts and both texture layers
- Base / Outer editing modes and per-part/per-face selection
- Rectangle selection with drag-to-move, internal copy/paste, and horizontal/vertical flips
- Advanced drawing tools: adjustable square brush/eraser, straight line, rectangle, and ellipse
- Live shape previews with outline/filled rectangle and ellipse modes; shape strokes support UV filters, mirror painting, and grouped undo

### 02 — Character Preview

A skin should be inspected as a character, not only as a flat texture.

- Live 3D preview using the actual edited skin texture
- Classic and Slim geometry support
- Interactive orbit and zoom controls
- Outer-layer rendering
- Model-aware texture validation for base-layer alpha and pixels outside mapped UV faces
- Import integrity checks for exact skin dimensions, with face-by-face legacy 64 × 32 conversion

### 03 — Color Studio

A dedicated environment for building cohesive skin palettes.

- Built-in and custom color swatches with up to 48 locally persisted custom colors
- Generate five-step hue-shift color ramps from the selected color
- Add generated ramps to the custom palette
- Replace every exact occurrence of the selected texture color with a chosen ramp color (undoable)
- Planned: base, shadow, deep-shadow, highlight, and accent ramps
- Planned: hue shifting and palette remapping
- Planned: reference-image palette extraction

### 04 — Style Engine

Style presets should define a repeatable coloring language—not simply put a filter over the finished image.

| Style direction | Intended character |
| --- | --- |
| Overshading | Stronger tonal separation and layered depth |
| Hue Shifting | Controlled hue movement through shadow and highlight ramps |
| Pillow Shading | Soft, rounded tonal transitions |
| Light-Source Shading | Consistent lighting direction and form-aware shadows |
| Hive-inspired | Bright, clean, stylized palette direction |
| Jappa-inspired | Grounded, game-like palette direction |
| Custom | User-defined ramps, contrast, and lighting rules |

*Style names describe visual directions and are not claims of affiliation, endorsement, or official presets from other studios.*

### 05 — Image to Skin

A guided workflow for translating a visual reference into a Minecraft-ready texture.

The planned setup lets creators define the output before generation:

| Configuration | Options |
| --- | --- |
| Model | Classic / Slim |
| Shading style | Overshading / Hue Shifting / Pillow / Custom |
| Outer layer | On / Off |
| Detail target | Low / Medium / High |
| Export | Minecraft skin PNG |

### 06 — Project Library

Planned project organization for skins, references, palettes, and reusable creative assets.

---

## Current implementation

Pictale is in its foundation stage. The core editor, skin-aware layer controls, 3D interaction, lighting, palette tools, starter presets, and a first procedural Image-to-Skin workflow are implemented. Semantic AI character understanding and the project library remain roadmap items.

### Working in the current foundation

| Capability | Status | Notes |
| --- | :---: | --- |
| React + TypeScript + Vite app | Available | Application foundation |
| Responsive editor layout | Available | Desktop and mobile layout |
| 64 × 64 canvas | Available | Pixel texture workspace |
| Brush | Available | Paint selected color |
| Eraser | Available | Clear pixels to transparency |
| Bucket fill | Available | Contiguous region fill |
| Eyedropper | Available | Sample a non-transparent pixel |
| Color palette | Available | Built-in swatches plus up to 48 locally persisted custom colors |
| Hex color input | Available | Direct color value entry and custom palette creation |
| Hue-shift ramp | Available | Generates five coordinated colors; add to palette or replace the selected texture color with undo support |
| Advanced palette mapping | Available | Editable five-role ramp; maps texture luminance to tonal roles while preserving transparency |
| Skin color presets | Available | Forest, Ocean, Sunset, Royal, and Monochrome presets recolor existing pixels and add preset colors to the palette |
| Image-to-Skin Studio | Available (advanced procedural pipeline) | Local image upload, heuristic segmentation, adaptive palette extraction, adjustable crop padding, mask refinement, contrast/saturation controls, per-part regeneration, and generation diagnostics; best suited to front-facing full-body references |
| Undo / redo | Available | In-memory history, grouped by brush/eraser stroke |
| PNG export | Available | Exports a 64 × 64 texture with transparency |
| Texture import | Available | Accepts exact 64 × 64 modern skins and converts legacy 64 × 32 skins; unsupported dimensions are rejected instead of stretched |
| Classic / Slim selector | Available | Switches the actual preview arm geometry |
| Skin UV atlas definitions | Available | Face-level UV rectangles for six faces across six body parts and two texture layers |
| UV Guide overlay | Available | Per-face outlines and labels, with selected part/face highlighting |
| Base / Outer paint modes | Available | Restricts canvas tools to mapped faces for the selected texture layer |
| Per-part layer visibility | Available | Independently toggles Base and Outer for each body part in the canvas and 3D preview |
| 3D body-part picking | Available | Raycasting selects the nearest visible character part and synchronizes the UV editor filter |
| Lighting engine | Available | Real ambient and camera-light controls with four profiles and manual adjustment |
| Outer layer visibility and opacity | Available | Non-destructive canvas and 3D preview controls; exported texture pixels are preserved |
| Face-by-face selection | Available | Filter by body part and face; painting and fill stay inside the selected UV faces |
| Rectangle selection | Available | Drag to select a rectangular texture region; drag inside an existing selection to move its pixels |
| Selection transforms | Available | Copy/paste selected regions and flip them horizontally or vertically; operations are undoable |
| Mirror painting | Available | Optional UV-aware bilateral symmetry for brush, eraser, and shape strokes across matching body parts and faces, including Classic and Slim arm layouts |
| Brush size | Available | Adjustable 1–8 px square footprint for brush and eraser; also controls outline thickness for line and shape tools |
| Line / rectangle / ellipse | Available | Drag-to-draw pixel-rasterized geometry with live preview; rectangle and ellipse support outline or filled mode |
| Skin validation | Available | Checks empty textures, base-layer transparency, and visible pixels outside the active model UV map; reports warnings without blocking export |
| Import integrity | Available | Accepts 64 × 64 and legacy 64 × 32 textures; mirrors legacy limb faces into the modern left-limb UVs and rejects unsupported dimensions |
| Shading style selector | Available | Overshading, Hive-inspired, Hue Shifting, Pillow Shading, and Light Source presets |
| Procedural shading engine | Available | Applies style-specific pixel color transforms with adjustable strength; respects UV part/face/layer filters and is undoable |
| Character preview | Available | Live skinview3d renderer using the edited texture |
| Local project persistence | Available | Autosaves texture, selected color, and model setting in browser localStorage; no cloud sync |

### P2 — Image-to-Skin Advanced Pipeline

The Image-to-Skin workflow now includes additional deterministic processing controls:

| Capability | Implementation | Limitations |
| --- | --- | --- |
| Adaptive palette extraction | Median-cut palette extraction from a sampled RGB histogram | Quantization may merge subtle colors |
| Palette size control | Adjustable 4–48 color target | More colors do not guarantee better reconstruction |
| Smart crop padding | Expands the estimated character bounds before UV sampling | Bounding-box estimation remains heuristic |
| Segmentation assistance toggle | Enables or bypasses foreground and semantic candidate masks | Bypassing masks does not improve semantic understanding |
| Mask refinement | Balanced, Keep details, and Clean silhouette 3×3 mask refinement | Can remove small intentional details |
| Edge-aware sampling | Samples nearby source pixels with a color-distance gate to reduce edge color bleeding | Does not infer hidden geometry or texture details |
| Contrast and saturation controls | Adjusts sampled source colors before palette matching | Global adjustments can affect skin, clothing, and hair together |
| Per-part reconstruction controls | Regenerate selected body regions and merge only selected parts into the existing skin | Uses fixed front-reference anatomy regions; unselected editor parts are preserved |
| Generation diagnostics | Reports visible pixels, mapped UV pixels, palette size, and coverage per body part | Diagnostics measure texture occupancy, not visual likeness |
| Local processing | Source image and masks are processed in the browser | No server-side trained model is used |

The pipeline is still a procedural front-reference-to-UV converter. It does not yet perform learned pose estimation, true semantic segmentation, multi-view reconstruction, or trained AI inference. Complex poses, occlusion, side/back views, and detailed accessories still require manual editing.

### P2 — Advanced Skin Intelligence

The current P2 implementation adds working, deterministic tools to the editor:

| Capability | Implementation | Limitations |
| --- | --- | --- |
| Surface-aware shading | Uses UV face orientation and a directional light vector to shade texture pixels | 2D UV-face approximation; not a geometry-normal bake |
| Normal-aware lighting | Face-direction diffuse shading is available as a texture operation | Does not calculate per-pixel 3D surface normals |
| Color harmony | Analogous, complementary, and triadic palette generation | Rule-based color theory |
| Smart color suggestions | Derives a suggested harmony from dominant colors in the current skin | Suggestions are deterministic, not ML predictions |
| Automatic skin cleanup | Removes isolated single pixels from mapped UV faces | Review the result; intentional single-pixel details can also be removed |
| Texture consistency | Maps visible colors to the nearest active palette/custom swatch | Palette quantization can simplify deliberate color variation |
| Custom preset editor | Save, apply, and delete local palette + shading presets | Stored in browser localStorage on this device |
| Custom lighting profiles | Save and reuse named ambient/key-light combinations | Local-only; no cloud sync |
| Skin quality analyzer | Reports UV coverage, stray pixels, isolated pixels, color count, warnings, and heuristic score | Score is diagnostic guidance, not artistic judgement or a compatibility guarantee |
| Advanced skin material | Standard, Ghost, and Cutout material preview modes with opacity and alpha-test controls | Preview-only material simulation; does not rewrite the skin texture |\n| Preview environment | Studio, Dark, and Warm renderer backgrounds | Viewing-only; does not modify exported texture |

The P2 tools are undoable when they modify texture pixels. Custom presets and lighting profiles are persisted locally. The 3D preview environment affects only the renderer background.

### What “done” means here

A control appearing in the interface does not mean its underlying system is complete. Pictale tracks UI scaffolding separately from functional editor, rendering, and generation capabilities to keep development status transparent.

---

## Skin UV atlas

The editor maps all six faces (Top, Bottom, Right, Front, Left, Back) for the head, body, both arms, and both legs across both base and outer layers. Every face has an individual zero-based texture rectangle based on the [Minecraft skin technical specification](https://github.com/minotar/skin-spec).

The UV Guide draws face-level outlines directly on the texture canvas. Solid outlines identify base faces and dashed outlines identify outer faces. Select a body part and face to highlight the corresponding UV rectangles and constrain brush, eraser, bucket fill, and eyedropper operations to that selection. The All, Base, and Outer layer modes work alongside face selection. Rectangle selection operates on the full texture atlas so it can cover arbitrary regions; moving, copying, pasting, and flipping preserve pixel values and transparency.

Classic and Slim share atlas placement, but Slim arm top, bottom, front, and back faces use three texels instead of four. The unused fourth columns are excluded from those face selections. Mirror painting can be toggled from the canvas toolbar. It maps each painted UV pixel to the corresponding opposite-side face, reverses the face-local horizontal coordinate, and pairs right/left arms and legs. Head and body faces mirror across their own UV face pairs. The symmetry mapping is model-aware and supports Classic and Slim arm widths. Mirror painting applies to brush, eraser, line, rectangle, and ellipse strokes; bucket fill and selection transforms remain independent. Brush size ranges from 1–8 pixels and uses a square footprint. Line and outline tools use the selected stroke size. Rectangle and ellipse tools can switch between outline and filled rendering. Shape previews are shown while dragging, and each completed gesture is one undoable edit.

## Image-to-Skin: technical direction

The current procedural v1 is an initial baseline. The longer-term AI workflow is planned as a sequence of specialized stages. The goal is to create a texture that is both visually recognizable and structurally valid—not just shrink a reference image.

```mermaid
flowchart TD
    A[Reference image] --> B[Character and feature analysis]
    B --> C[Design breakdown]
    C --> D[Model-aware UV planning]
    D --> E[64 × 64 pixel construction]
    E --> F[Palette and shading pass]
    F --> G[Texture cleanup]
    G --> H[Skin validation]
    H --> I[Preview and export]
```

**Pipeline responsibilities**

1. **Reference analysis** — identify the subject, silhouette, clothing, hair, accessories, and major color regions.
2. **Design breakdown** — translate visual features into a skin-friendly plan.
3. **Model-aware UV planning** — assign features to the correct body-part regions for the selected model.
4. **Pixel construction** — create readable details at Minecraft skin resolution.
5. **Palette and shading** — apply the chosen color ramps, contrast, and lighting direction.
6. **Texture cleanup** — correct stray pixels, seams, and inconsistent regions.
7. **Validation** — check dimensions, mapping, transparency, and output constraints.
8. **Preview and export** — inspect the result and produce a usable skin texture.

### Non-negotiable output rules

- Respect Minecraft's 64 × 64 skin texture layout.
- Treat Classic and Slim as different model configurations.
- Preserve transparent pixels where transparency is intentional.
- Keep base texture and outer-layer details distinct.
- Keep important character features readable at skin scale.
- Produce an editable result rather than a flattened, opaque image.

---

## System architecture

The frontend and AI service are intentionally separated. Editing and exporting a texture should not depend on an AI endpoint being online.

```mermaid
flowchart LR
    U[Creator] --> W[Pictale Web App]
    W --> E[2D Skin Editor]
    W --> P[3D Preview]
    W --> C[Color and Style Systems]
    W -. future integration .-> API[AI Service API]
    API --> A[Analysis and Generation Pipeline]
    A --> V[Validation]
    V --> API
    E --> X[PNG Export]
    P --> X
```

| Layer | Planned responsibility | Technology |
| --- | --- | --- |
| Web application | Workspace, state, navigation, user interactions | React + TypeScript |
| 2D editor | Pixel drawing and texture operations | HTML Canvas |
| 3D renderer | Minecraft character geometry and texture preview | Three.js |
| Skin core | Texture data, UV definitions, validation contracts | TypeScript modules |
| AI service | Reference analysis and generation pipeline | Python + FastAPI |
| Deployment | Frontend hosting | Vercel |

*The architecture diagram represents the intended direction. The current repository is still a small frontend foundation.*

## Technology

<div align="center">

![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=20232A)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)
![Lucide](https://img.shields.io/badge/Icons-Lucide-F56565?style=flat-square)

</div>

- **React 18** — component-based user interface.
- **TypeScript 5.7** — typed application code.
- **Vite 6** — development server and production bundling.
- **Lucide React** — interface iconography.
- **Canvas 2D** — current pixel editing surface.
- **skinview3d + Three.js** — Minecraft skin renderer, raycast-based body-part picking, lighting, and Classic / Slim model support.
- **Python + FastAPI** — planned AI service.

---

## Get started

### Requirements

- Node.js 20+
- npm
- Git

### Installation

```bash
git clone https://github.com/onlyvel/Pictale.git
cd Pictale
npm install
npm run dev
```

Vite will display the local development URL after the server starts.

### Available scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Run TypeScript project build and create production assets |
| `npm run preview` | Preview the production build locally |

---

## Repository layout

```text
Pictale/
├── docs/
│   └── assets/
│       └── pictale-hero.svg  # README visual identity artwork
├── .github/
│   └── workflows/
│       └── ci.yml           # Continuous integration workflow
├── src/
│   ├── components/
│   │   ├── SkinPreview.tsx  # Live 3D skin renderer\n│   │   └── ImageToSkinStudio.tsx # Guided local image-to-skin workflow
│   ├── lib/
│   │   ├── skinUv.ts         # Face-level 64 × 64 UV definitions
│   │   ├── skinValidation.ts # Model-aware texture validation
│   │   ├── skinImport.ts     # Legacy texture conversion and size checks
│   │   ├── skinSelection.ts  # Rectangle selection and pixel transforms
│   │   ├── skinSymmetry.ts   # UV-aware bilateral mirror mapping
│   │   ├── skinTools.ts      # Brush stamping and shape rasterization
│   │   ├── imageToSkin.ts    # Procedural image-to-UV generation pipeline
│   │   ├── imageToSkinAnalysis.ts # Character diagnostics and segmentation masks
│   │   ├── imageToSkinSegmentation.ts # Local foreground, hair, clothing and accessory candidate masks
│   │   └── skinPresets.ts    # Reusable skin palette and shading presets
│   ├── App.tsx              # Editor workspace and interactions
│   ├── main.tsx             # React application entry
│   └── styles.css           # Application styling and responsive layout
├── index.html
├── package.json
├── tsconfig.json
├── tsconfig.app.json
├── tsconfig.node.json
├── vite.config.ts
└── README.md
```

This is the current foundation layout. The Image-to-Skin studio now computes local foreground, hair-candidate, clothing-region, and accessory-candidate masks; uses the estimated character bounds during UV sampling; anchors outer-layer details to those masks; supports selected-part regeneration; and extrudes edge colors into unused UV gutter pixels. These masks are deterministic heuristic segmentation, not a trained semantic AI model. They do not reliably understand arbitrary poses, overlapping characters, complex backgrounds, or true accessory boundaries. UV gutter extrusion reduces filtered edge bleed but is not full 3D seam correspondence. A learned segmentation model and landmark-driven UV reconstruction remain future work.

---

## Engineering principles

**01 · Skin-aware by design**  
Minecraft UV mapping and model geometry are first-class constraints.

**02 · Pixel integrity**  
The editor should preserve crisp pixel edges and intentional transparency.

**03 · Model correctness**  
Classic and Slim must use the correct geometry and mapping—not just a cosmetic toggle.

**04 · Non-destructive editing**  
Creators should be able to experiment, inspect changes, and undo operations.

**05 · Style consistency**  
Shading presets should be built from explicit palette and lighting rules.

**06 · Human-editable AI output**  
AI-generated textures should remain understandable and editable in the editor.

**07 · Offline-tolerant core**  
Core pixel editing and export should remain useful without AI services.

**08 · Honest capability tracking**  
Planned features, interface prototypes, and working systems must be clearly distinguished.

---

## Roadmap

The roadmap is organized by dependencies: establish reliable skin data and editing first, then rendering and advanced creative systems, then AI workflows.

| Phase | Milestone | Focus |
| :---: | --- | --- |
| 01 | Foundation | App shell, tooling, initial canvas |
| 02 | Core Editor | Reliable pixel operations, import, history, export |
| 03 | Skin Core + 3D | Face-level UV atlas, selection, and initial texture validation; per-face 3D picking and lighting controls |
| 04 | Advanced Editing | Layers, selection transforms, symmetry painting, editing quality |
| 05 | 3D Interaction + Lighting | Part picking, independent layer visibility, lighting profiles |
| 05 | 3D Interaction + Lighting | Part picking, independent layer visibility, lighting profiles |
| 06 | Color Studio | Advanced palettes, ramps, color operations |
| 07 | Style Engine | Shading rules and style presets |
| 08 | Image to Skin | Procedural v1 shipped; improve semantic analysis and UV reconstruction |
| 09 | AI Refinement | Mapping, cleanup, validation, iteration |
| 10 | Library + QA | Project management, performance, accessibility |
| 11 | Release | Deployment, documentation, public launch |

<sub>Milestones are directional and may change as technical requirements are validated.</sub>

---

## Contributing

Pictale is in early development. Contributions that improve correctness, usability, documentation, and maintainability are welcome.

### A useful contribution should

- Solve a focused problem.
- Preserve existing editor behavior unless a change is intentional.
- Include clear reproduction steps for bug fixes.
- Update documentation when setup or behavior changes.
- Avoid introducing dependencies without a clear reason.

### Suggested workflow

1. Fork the repository.
2. Create a focused feature branch.
3. Make and test your changes.
4. Run `npm run build`.
5. Open a pull request with a concise explanation and screenshots when relevant.

For larger changes, open an issue first to discuss the approach.

## Project status & scope

Pictale is an independent, community-oriented project in development. Minecraft is a trademark of Mojang Studios. This project is not affiliated with, endorsed by, or sponsored by Mojang Studios or Microsoft.

## License

**No license has been added yet.** Until a license is selected and committed, the repository should be treated as all rights reserved. Do not assume permission to redistribute or reuse the code.

---

<div align="center">

### PICTALE

**Every Pixel Tells a Story.**

Made for the details that make a character yours.

[GitHub Repository](https://github.com/onlyvel/Pictale)

</div>
