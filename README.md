# Pictale

**Every Pixel Tells a Story.**

Pictale is a browser-first Minecraft skin creation studio focused on pixel editing, 3D preview, palette design, shading workflows, and guided AI image-to-skin generation.

## Current status

Foundation build **v0.1.0**. The repository contains the React + TypeScript application shell and an interactive 64×64 texture canvas.

### Implemented in this foundation
- React + TypeScript + Vite application
- Responsive editor workspace
- 64×64 pixel canvas
- Brush, eraser, bucket fill, and eyedropper tools
- Color palette and hex color input
- Undo and redo history
- Classic / Slim configuration selector
- Transparent PNG texture export

### Planned
- Minecraft-accurate UV template and skin validation
- Real Three.js character renderer
- Layer-aware editing and outer-layer support
- Color Studio and style-based shading engine
- Guided Image-to-Skin workflow
- AI character analysis, segmentation, mapping, and refinement

## Development

Requires Node.js 20+.

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build
```

## Architecture direction

- **Web app:** React + TypeScript
- **2D editor:** HTML Canvas
- **3D renderer:** Three.js (planned)
- **Skin core:** typed texture, geometry, and UV contracts
- **AI service:** Python + FastAPI (planned; separate from frontend)
- **Frontend hosting:** Vercel free tier

The editor must remain usable independently of the AI service. Heavy AI inference and training are not part of the Vercel frontend runtime.

## Project principles

1. Preserve the reference character's recognizable design.
2. Use Minecraft's actual 64×64 UV layout rather than naive image resizing.
3. Treat Classic and Slim as distinct geometry/mapping configurations.
4. Keep base and outer layers separate, with transparency preserved.
5. Make shading style-aware and material-aware.
6. Validate generated textures before export.

## License

Not specified yet.
