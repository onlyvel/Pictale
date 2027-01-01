import { useEffect, useRef } from "react";
import { SkinViewer } from "skinview3d";
import { getSkinUvFaceAt } from "../lib/skinUv";

type SkinPreviewProps = {
  pixels: string[];
  model: "Classic" | "Slim";
  outerLayerVisible: boolean;
  outerLayerOpacity: number;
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
  return texture.toDataURL("image/png");
}

export default function SkinPreview({ pixels, model, outerLayerVisible, outerLayerOpacity }: SkinPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewerRef = useRef<SkinViewer | null>(null);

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
    const controls = viewer.controls;
    controls.enableRotate = true;
    controls.enableZoom = true;
    controls.enablePan = false;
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
      controls.dispose();
      viewer.dispose();
      viewerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const skin = makeSkinDataUrl(pixels, model, outerLayerVisible, outerLayerOpacity);
    if (!skin) return;
    viewer.loadSkin(skin, { model: model === "Slim" ? "slim" : "default" })
      .catch(() => {
        // Keep the last successfully rendered texture if an update cannot be loaded.
      });
  }, [pixels, model, outerLayerVisible, outerLayerOpacity]);

  return (
    <div className="skin-preview-host">
      <canvas ref={canvasRef} aria-label={`Minecraft skin 3D preview, ${model} model`} />
      <span className="preview-hint">Drag to rotate · Scroll to zoom</span>
    </div>
  );
}
