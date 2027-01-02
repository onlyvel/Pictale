import { useEffect, useState } from "react";
import { runOnnxSegmentation, type OnnxSegmentationManifest } from "../lib/aiModelRuntime";
import type { CharacterAnalysis } from "../lib/imageToSkinAnalysis";
import type { SkinPart } from "../lib/skinUv";

type Props = { source: ImageData | null; onAnalysis: (analysis: CharacterAnalysis) => void };

const maskConfidence = (mask: Uint8Array, confidence: Float32Array) => {
  let total = 0;
  let count = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i]) { total += confidence[i] ?? 0; count++; }
  return count ? total / count : 0;
};

export default function OnnxModelPanel({ source, onAnalysis }: Props) {
  const [modelFile, setModelFile] = useState<File | null>(null);
  const [hostedModel, setHostedModel] = useState<Blob | null>(null);
  const [hostedManifest, setHostedManifest] = useState<OnnxSegmentationManifest | null>(null);
  const [modelSource, setModelSource] = useState<"hosted" | "manual" | "none">("none");
  const [manifestFile, setManifestFile] = useState<File | null>(null);
  const [provider, setProvider] = useState<"wasm" | "webgpu">("wasm");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [modelResponse, manifestResponse, cardResponse] = await Promise.all([
          fetch("/models/pictale-segmentation.onnx"),
          fetch("/models/pictale-model-manifest.json"),
          fetch("/models/pictale-model-card.json"),
        ]);
        if (!modelResponse.ok || !manifestResponse.ok || !cardResponse.ok) throw new Error("No verified production model bundle is installed.");
        const length = Number(modelResponse.headers.get("content-length") ?? 0);
        if (length > 250 * 1024 * 1024) throw new Error("Hosted model exceeds the 250 MB browser limit.");
        const [modelBytes, manifestBytes, card] = await Promise.all([
          modelResponse.arrayBuffer(), manifestResponse.arrayBuffer(), cardResponse.json()
        ]);
        if (modelBytes.byteLength === 0 || modelBytes.byteLength > 250 * 1024 * 1024) throw new Error("Hosted model has an invalid size.");
        if (!card || card.training_data?.profile !== "real-world") throw new Error("Hosted model is blocked: only a reviewed real-world data profile can be loaded as production.");
        const manifest = JSON.parse(new TextDecoder().decode(manifestBytes)) as OnnxSegmentationManifest;
        if (card.model_id !== manifest.id || card.version !== manifest.version) throw new Error("Model card identity does not match the runtime manifest.");
        const modelRecord = card.files?.["pictale-segmentation.onnx"];
        const manifestRecord = card.files?.["pictale-model-manifest.json"];
        if (!modelRecord?.sha256 || !manifestRecord?.sha256) throw new Error("Model card is missing required SHA-256 file hashes.");
        const toHex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
        const [modelHash, manifestHash] = await Promise.all([
          crypto.subtle.digest("SHA-256", modelBytes), crypto.subtle.digest("SHA-256", manifestBytes)
        ]);
        if (toHex(modelHash) !== modelRecord.sha256 || toHex(manifestHash) !== manifestRecord.sha256) throw new Error("Hosted model bundle failed SHA-256 integrity verification.");
        if (modelRecord.bytes !== modelBytes.byteLength || manifestRecord.bytes !== manifestBytes.byteLength) throw new Error("Hosted model bundle file-size metadata does not match.");
        const blob = new Blob([modelBytes], { type: "application/octet-stream" });
        if (active) { setHostedModel(blob); setHostedManifest(manifest); setModelSource("hosted"); setStatus(`Verified production model · ${manifest.id} v${manifest.version}`); }
      } catch {
        if (active) setStatus("No verified production model found. A matching real-world model card and SHA-256 hashes are required; you can still load a model manually for experimental use.");
      }
    };
    void load();
    return () => { active = false; };
  }, []);

  const [activeModel, setActiveModel] = useState<{ id: string; version: string } | null>(null);
  const [activeBackend, setActiveBackend] = useState<"wasm" | "webgpu" | null>(null);
  const [diagnostics, setDiagnostics] = useState<{
    confidenceKind: "softmax" | "unavailable";
    meanConfidence: number | null;
    lowConfidenceFraction: number | null;
    classPixelCounts: Record<string, number>;
    performance: { sessionCreationMs: number; preprocessingMs: number; inferenceMs: number; postprocessMs: number; totalMs: number; wasmThreads: number | null };
  } | null>(null);

  const manualSelection = Boolean(modelFile || manifestFile);
  const selectedModel: Blob | null = manualSelection ? modelFile : hostedModel;
  const selectedManifest = manualSelection ? null : hostedManifest;
  const canRun = Boolean(source && (manualSelection ? modelFile && manifestFile : hostedModel && hostedManifest));

  useEffect(() => {
    setDiagnostics(null);
    setActiveModel(null);
    setActiveBackend(null);
  }, [source]);

  const run = async () => {
    if (!source || !selectedModel || !canRun) return;
    setBusy(true);
    setError("");
    setStatus("");
    setDiagnostics(null);
    setActiveBackend(null);
    try {
      const manifest = manualSelection
        ? JSON.parse(await manifestFile!.text()) as OnnxSegmentationManifest
        : selectedManifest!;
      const result = await runOnnxSegmentation(selectedModel, source, manifest, provider);
      let left = source.width, top = source.height, right = -1, bottom = -1;
      for (let y = 0; y < source.height; y++) for (let x = 0; x < source.width; x++) {
        if (result.foreground[y * source.width + x]) {
          left = Math.min(left, x); top = Math.min(top, y);
          right = Math.max(right, x); bottom = Math.max(bottom, y);
        }
      }
      if (right < left || bottom < top) throw new Error("The selected model returned an empty foreground mask. Check its class mapping.");
      const base = maskConfidence(result.foreground, result.confidence);
      const detections = [
        { label: "AI character silhouette", detail: "Foreground class predicted by the selected ONNX model.", confidence: base },
        { label: "AI hair segmentation", detail: "Pixels mapped to the manifest hair class.", confidence: maskConfidence(result.hair, result.confidence) },
        { label: "AI clothing segmentation", detail: "Pixels mapped to the manifest clothing class.", confidence: maskConfidence(result.clothing, result.confidence) },
        { label: "AI accessory segmentation", detail: "Pixels mapped to the manifest accessory class.", confidence: maskConfidence(result.accessories, result.confidence) },
        { label: "Model inference", detail: `${result.model.id} · version ${result.model.version} · ONNX Runtime Web`, confidence: base },
      ];
      const parts = (["Head", "Body", "Right arm", "Left arm", "Right leg", "Left leg"] as SkinPart[]).map(part => ({ part, confidence: base }));
      setDiagnostics(result.diagnostics);
      setActiveModel({ id: result.model.id, version: result.model.version });
      setActiveBackend(result.backend);
      onAnalysis({
        bounds: { left, top, right, bottom },
        detections,
        parts,
        masks: { foreground: result.foreground, hair: result.hair, clothing: result.clothing, accessories: result.accessories },
      });
      setModelSource(modelFile || manifestFile ? "manual" : "hosted");
      setStatus(`AI masks ready · ${result.model.id} v${result.model.version}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "AI model inference failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="image-skin-diagnostics" style={{ marginTop: 12 }}>
      <strong>Pretrained AI · ONNX</strong>
      <p className="helper-copy">PICTALE first checks its same-origin <code>/models</code> folder. If no approved bundle is installed, load a compatible ONNX model and manifest manually. Inference runs locally in this browser.</p>
      <small role="status">{modelSource === "hosted" ? "Bundled model detected." : modelSource === "manual" ? "Using manually selected model." : status}</small>
      <label className="image-skin-field"><span>ONNX model file</span><input type="file" accept=".onnx,application/octet-stream" onChange={event => { setModelFile(event.currentTarget.files?.[0] ?? null); setModelSource("manual"); setDiagnostics(null); setActiveModel(null); setActiveBackend(null); }}/></label>
      <label className="image-skin-field"><span>Model manifest</span><input type="file" accept=".json,application/json" onChange={event => { setManifestFile(event.currentTarget.files?.[0] ?? null); setModelSource("manual"); setDiagnostics(null); setActiveModel(null); setActiveBackend(null); }}/></label>
      <label className="image-skin-field"><span>Inference backend</span><select value={provider} onChange={event => { setProvider(event.target.value as "wasm" | "webgpu"); setDiagnostics(null); setActiveBackend(null); }}><option value="wasm">WASM · compatible</option><option value="webgpu">WebGPU · experimental</option></select></label>
      <button className="button secondary full" disabled={!canRun || busy} onClick={run}>{busy ? "Running AI inference…" : "Run pretrained AI analysis"}</button>
      {status && <small>{status}</small>}
      {modelFile && !manifestFile && <p className="image-skin-error" role="status">A manually selected ONNX model must be paired with its own matching manifest.</p>}
      {manifestFile && !modelFile && <p className="image-skin-error" role="status">Select the ONNX file that belongs to this manifest.</p>}
      {diagnostics && (
        <div className="image-skin-diagnostics" aria-live="polite">
          <strong>Inference quality diagnostics</strong>
          {diagnostics.confidenceKind === "softmax" ? (
            <>
              <p className="helper-copy">Mean pixel confidence: {(diagnostics.meanConfidence! * 100).toFixed(1)}% · Low-confidence pixels (&lt;60%): {(diagnostics.lowConfidenceFraction! * 100).toFixed(1)}%</p>
              {diagnostics.lowConfidenceFraction! > 0.25 && <p className="image-skin-error" role="status">High uncertainty detected. Review the segmentation before applying it.</p>}
            </>
          ) : <p className="helper-copy">This model outputs class IDs, not logits. Calibrated confidence is unavailable.</p>}
          <small>{Object.entries(diagnostics.classPixelCounts).filter(([, count]) => count > 0).map(([label, count]) => `${label}: ${count.toLocaleString()}`).join(" · ")}</small>
          <p className="helper-copy">Runtime: {diagnostics.performance.totalMs.toFixed(0)} ms total · {diagnostics.performance.inferenceMs.toFixed(0)} ms inference · {diagnostics.performance.sessionCreationMs.toFixed(0)} ms model setup · {diagnostics.performance.preprocessingMs.toFixed(0)} ms preprocessing.</p>
          {diagnostics.performance.wasmThreads !== null && <small>WASM worker threads: {diagnostics.performance.wasmThreads}{diagnostics.performance.wasmThreads === 1 ? " · single-thread compatibility mode" : " · adaptive mode"}</small>}
          <button className="button secondary full" onClick={() => {
            const report = {
              schemaVersion: 1,
              generatedAt: new Date().toISOString(),
              model: activeModel,
              backend: activeBackend ?? provider,
              browser: { userAgent: navigator.userAgent, hardwareConcurrency: navigator.hardwareConcurrency ?? null, crossOriginIsolated },
              sourceImage: { width: source?.width, height: source?.height },
              diagnostics,
              reviewRequired: true,
              note: "A successful inference run does not establish segmentation accuracy. Review masks against the source image."
            };
            const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = "pictale-browser-inference-report.json";
            anchor.click();
            URL.revokeObjectURL(url);
          }}>Export browser inference report</button>
        </div>
      )}
      {error && <p className="image-skin-error" role="alert">{error}</p>}
    </div>
  );
}
