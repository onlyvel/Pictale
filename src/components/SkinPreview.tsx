import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { Raycaster, Vector2, type Mesh } from "three";
import { SkinViewer } from "skinview3d";
import { getSkinUvFaceAt, type SkinPart } from "../lib/skinUv";
import type { LightingSettings } from "../lib/skinLighting";

type PartKey = "head" | "body" | "rightArm" | "leftArm" | "rightLeg" | "leftLeg";
const PARTS: Array<{ key: PartKey; label: SkinPart }> = [
  { key: "head", label: "Head" }, { key: "body", label: "Body" },
  { key: "rightArm", label: "Right arm" }, { key: "leftArm", label: "Left arm" },
  { key: "rightLeg", label: "Right leg" }, { key: "leftLeg", label: "Left leg" },
];

type LayerVisibility = Record<SkinPart, { base: boolean; outer: boolean }>;
type SkinPreviewProps = {
  pixels: string[];
  model: "Classic" | "Slim";
  environment: "Studio" | "Dark" | "Warm";
  materialProfile: "Standard" | "Ghost" | "Cutout";
  outerLayerVisible: boolean;
  outerLayerOpacity: number;
  layerVisibility: LayerVisibility;
  lighting: LightingSettings;
  onSelectPart: (part: SkinPart) => void;
};

function makeSkinDataUrl(pixels: string[], model: "Classic" | "Slim", outerLayerVisible: boolean, outerLayerOpacity: number) {
  const texture = document.createElement("canvas");
  texture.width = 64;
  texture.height = 64;
  const context = texture.getContext("2d");
  if (!context) return "";
  pixels.forEach((pixel, index) => {
    if (pixel === "transparent") return;
    const face = getSkinUvFaceAt(index % 64, Math.floor(index / 64), model);
    if (face?.layer === "outer" && !outerLayerVisible) return;
    context.globalAlpha = face?.layer === "outer" ? outerLayerOpacity / 100 : 1;
    context.fillStyle = pixel;
    context.fillRect(index % 64, Math.floor(index / 64), 1, 1);
  });
  context.globalAlpha = 1;
  return texture.toDataURL("image/png");
}

export default function SkinPreview({ pixels, model, environment, materialProfile, outerLayerVisible, outerLayerOpacity, layerVisibility, lighting, onSelectPart }: SkinPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewerRef = useRef<SkinViewer | null>(null);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;

    const viewer = new SkinViewer({
      canvas,
      width: Math.max(1, host.clientWidth),
      height: Math.max(1, host.clientHeight),
      background: 0xf7f6fa,
      enableControls: true,
    });
    viewer.controls.enableRotate = true;
    viewer.controls.enableZoom = true;
    viewer.controls.enablePan = false;
    viewerRef.current = viewer;

    const resize = () => {
      viewer.width = Math.max(1, host.clientWidth);
      viewer.height = Math.max(1, host.clientHeight);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    return () => {
      observer.disconnect();
      viewer.controls.dispose();
      viewer.dispose();
      viewerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const skin = makeSkinDataUrl(pixels, model, outerLayerVisible, outerLayerOpacity);
    if (!skin) return;
    let active = true;
    viewer.loadSkin(skin, { model: model === "Slim" ? "slim" : "default" })
      .then(() => {
        if (!active) return;
        PARTS.forEach(({ key, label }) => {
          const bodyPart = viewer.playerObject.skin[key];
          bodyPart.innerLayer.visible = layerVisibility[label].base;
          bodyPart.outerLayer.visible = layerVisibility[label].outer && outerLayerVisible;
        });
        const materialSettings = materialProfile === "Ghost"
          ? { opacity: 0.68, transparent: true, alphaTest: 0, depthWrite: false }
          : materialProfile === "Cutout"
            ? { opacity: 1, transparent: false, alphaTest: 0.5, depthWrite: true }
            : { opacity: 1, transparent: false, alphaTest: 0, depthWrite: true };
        PARTS.forEach(({ key }) => {
          const part = viewer.playerObject.skin[key];
          [part.innerLayer, part.outerLayer].forEach(layer => {
            const mesh = layer as unknown as Mesh;
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            materials.forEach(material => {
              material.opacity = materialSettings.opacity;
              material.transparent = materialSettings.transparent;
              material.alphaTest = materialSettings.alphaTest;
              material.depthWrite = materialSettings.depthWrite;
              material.needsUpdate = true;
            });
          });
        });
        viewer.render();
      })
      .catch(() => {
        // Keep the last successfully rendered texture if an update cannot be loaded.
      });
    return () => { active = false; };
  }, [pixels, model, outerLayerVisible, outerLayerOpacity, layerVisibility, materialProfile]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    PARTS.forEach(({ key, label }) => {
      const bodyPart = viewer.playerObject.skin[key];
      bodyPart.innerLayer.visible = layerVisibility[label].base;
      bodyPart.outerLayer.visible = layerVisibility[label].outer && outerLayerVisible;
    });
  }, [layerVisibility, outerLayerVisible, model, pixels]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const settings = materialProfile === "Ghost"
      ? { opacity: 0.68, transparent: true, alphaTest: 0, depthWrite: false }
      : materialProfile === "Cutout"
        ? { opacity: 1, transparent: false, alphaTest: 0.5, depthWrite: true }
        : { opacity: 1, transparent: false, alphaTest: 0, depthWrite: true };
    PARTS.forEach(({ key }) => {
      const part = viewer.playerObject.skin[key];
      [part.innerLayer, part.outerLayer].forEach(layer => {
        const mesh = layer as unknown as Mesh;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        materials.forEach(material => {
          material.opacity = settings.opacity;
          material.transparent = settings.transparent;
          material.alphaTest = settings.alphaTest;
          material.depthWrite = settings.depthWrite;
          material.needsUpdate = true;
        });
      });
    });
    viewer.render();
  }, [materialProfile, model, pixels]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const backgrounds = { Studio: 0xf7f6fa, Dark: 0x24232d, Warm: 0xf1e9df };
    const renderer = (viewer as unknown as { renderer?: { setClearColor: (color: number, alpha?: number) => void } }).renderer;
    renderer?.setClearColor(backgrounds[environment], 1);
    viewer.render();
  }, [environment]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    viewer.globalLight.intensity = lighting.ambient;
    viewer.cameraLight.intensity = lighting.key;
    viewer.render();
  }, [lighting]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    pointerStart.current = { x: event.clientX, y: event.clientY };
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const start = pointerStart.current;
    pointerStart.current = null;
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
    const viewer = viewerRef.current;
    const canvas = canvasRef.current;
    if (!viewer || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const pointer = new Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new Raycaster();
    raycaster.setFromCamera(pointer, viewer.camera);
    const targets = PARTS.flatMap(({ key, label }) => {
      const bodyPart = viewer.playerObject.skin[key];
      return [
        { root: bodyPart.innerLayer, label },
        { root: bodyPart.outerLayer, label },
      ].filter(target => target.root.visible);
    });
    const hit = raycaster.intersectObjects(targets.map(target => target.root), true)[0];
    if (!hit) return;
    let current: typeof hit.object | null = hit.object;
    while (current) {
      const target = targets.find(item => item.root === current);
      if (target) {
        onSelectPart(target.label);
        return;
      }
      current = current.parent;
    }
  };

  return (
    <div className="skin-preview-host">
      <canvas
        ref={canvasRef}
        aria-label={`Minecraft skin 3D preview, ${model} model. Click a body part to select its UV region.`}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => { pointerStart.current = null; }}
      />
      <span className="preview-hint">Drag to rotate · Scroll to zoom · Tap a body part to edit</span>
    </div>
  );
}
