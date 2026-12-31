import { useEffect, useRef } from "react";
import { SkinViewer, createOrbitControls } from "skinview3d";

type SkinPreviewProps = {
  pixels: string[];
  model: "Classic" | "Slim";
};

function makeSkinDataUrl(pixels: string[]) {
  const texture = document.createElement("canvas");
  texture.width = 64;
  texture.height = 64;
  const context = texture.getContext("2d");
  if (!context) return "";
  pixels.forEach((pixel, index) => {
    if (pixel === "transparent") return;
    context.fillStyle = pixel;
    context.fillRect(index % 64, Math.floor(index / 64), 1, 1);
  });
  return texture.toDataURL("image/png");
}

export default function SkinPreview({ pixels, model }: SkinPreviewProps) {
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
    });
    const controls = createOrbitControls(viewer);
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
    const skin = makeSkinDataUrl(pixels);
    if (!skin) return;
    viewer.loadSkin(skin, { model: model === "Slim" ? "slim" : "default" })
      .catch(() => {
        // Keep the last successfully rendered texture if an update cannot be loaded.
      });
  }, [pixels, model]);

  return (
    <div className="skin-preview-host">
      <canvas ref={canvasRef} aria-label={`Minecraft skin 3D preview, ${model} model`} />
      <span className="preview-hint">Drag to rotate · Scroll to zoom</span>
    </div>
  );
}
