import * as ort from "onnxruntime-web";

export type SemanticLabel = "background" | "foreground" | "hair" | "clothing" | "accessory" | "skin" | "face" | "other";

export type OnnxSegmentationManifest = {
  id: string;
  version: string;
  input: {
    name?: string;
    width: number;
    height: number;
    layout: "NCHW" | "NHWC";
    channelOrder: "RGB" | "BGR";
    scale: number;
    mean: [number, number, number];
    std: [number, number, number];
  };
  output: {
    name?: string;
    layout: "NCHW" | "NHWC";
    kind: "logits" | "class-map";
  };
  classes: Array<{ id: number; label: SemanticLabel }>;
};

export type ModelSegmentation = {
  backend: "wasm" | "webgpu";
  width: number;
  height: number;
  labels: Uint16Array;
  confidence: Float32Array;
  foreground: Uint8Array;
  hair: Uint8Array;
  clothing: Uint8Array;
  accessories: Uint8Array;
  model: { id: string; version: string; inputName: string; outputName: string };
  diagnostics: {
    confidenceKind: "softmax" | "unavailable";
    meanConfidence: number | null;
    lowConfidenceFraction: number | null;
    classPixelCounts: Record<SemanticLabel, number>;
    performance: { sessionCreationMs: number; preprocessingMs: number; inferenceMs: number; postprocessMs: number; totalMs: number; wasmThreads: number | null };
  };
};

const validateManifest = (manifest: OnnxSegmentationManifest) => {
  if (!manifest || typeof manifest !== "object") throw new Error("Model manifest must be a JSON object.");
  if (typeof manifest.id !== "string" || !manifest.id.trim() || typeof manifest.version !== "string" || !manifest.version.trim()) throw new Error("Model manifest needs a non-empty id and version.");
  if (!manifest.input || !manifest.output || typeof manifest.input !== "object" || typeof manifest.output !== "object") throw new Error("Model manifest is missing input or output specifications.");
  const input = manifest.input;
  const output = manifest.output;
  if (!Number.isInteger(input.width) || !Number.isInteger(input.height) || input.width < 16 || input.height < 16 || input.width > 1024 || input.height > 1024) throw new Error("Model input dimensions must be integers between 16 and 1024 pixels.");
  if (!["NCHW", "NHWC"].includes(input.layout) || !["RGB", "BGR"].includes(input.channelOrder)) throw new Error("Model input layout or channel order is unsupported.");
  if (!["NCHW", "NHWC"].includes(output.layout) || !["logits", "class-map"].includes(output.kind)) throw new Error("Model output layout or kind is unsupported.");
  if (!Array.isArray(input.mean) || input.mean.length !== 3 || !Array.isArray(input.std) || input.std.length !== 3) throw new Error("Model input mean and standard deviation must each contain three values.");
  if (!Array.isArray(manifest.classes) || manifest.classes.length < 2) throw new Error("Model manifest must define background and at least one semantic class.");
  const allowedLabels: SemanticLabel[] = ["background", "foreground", "hair", "clothing", "accessory", "skin", "face", "other"];
  if (manifest.classes.some(item => !item || !allowedLabels.includes(item.label))) throw new Error("Model manifest contains an unsupported semantic class label.");
  if (!manifest.classes.some(item => ["foreground", "hair", "clothing", "accessory", "skin", "face"].includes(item.label))) throw new Error("Model manifest must define at least one foreground semantic class.");
  if (new Set(manifest.classes.map(item => item.id)).size !== manifest.classes.length) throw new Error("Model class IDs must be unique.");
  if (manifest.classes.some((item, index) => !Number.isInteger(item.id) || item.id !== index)) throw new Error("Model class IDs must be contiguous and match output channel order, starting at 0.");
  if (manifest.classes[0]?.label !== "background") throw new Error("Semantic class 0 must be background.");
  if (![input.scale, ...input.mean, ...input.std].every(Number.isFinite)) throw new Error("Input normalization values must be finite numbers.");
  if (input.std.some(value => value === 0)) throw new Error("Input standard deviations cannot be zero.");
};

const resizeImage = (image: ImageData, width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not initialize model preprocessing canvas.");
  const source = document.createElement("canvas");
  source.width = image.width;
  source.height = image.height;
  const sourceContext = source.getContext("2d");
  if (!sourceContext) throw new Error("Could not initialize source image canvas.");
  sourceContext.putImageData(image, 0, 0);
  context.drawImage(source, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
};

const toInputTensor = (image: ImageData, manifest: OnnxSegmentationManifest) => {
  const { width, height, layout, channelOrder, scale, mean, std } = manifest.input;
  const resized = resizeImage(image, width, height).data;
  const tensor = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const source = (y * width + x) * 4;
    const values = [resized[source], resized[source + 1], resized[source + 2]];
    if (channelOrder === "BGR") values.reverse();
    for (let channel = 0; channel < 3; channel++) {
      const value = (values[channel] * scale - mean[channel]) / std[channel];
      const target = layout === "NCHW" ? channel * width * height + y * width + x : (y * width + x) * 3 + channel;
      tensor[target] = value;
    }
  }
  return new ort.Tensor("float32", tensor, layout === "NCHW" ? [1, 3, height, width] : [1, height, width, 3]);
};

const decodeOutput = (data: ArrayLike<number>, dims: readonly number[], manifest: OnnxSegmentationManifest) => {
  const outputWidth = manifest.output.layout === "NCHW" ? dims[3] : dims[2];
  const outputHeight = manifest.output.layout === "NCHW" ? dims[2] : dims[1];
  const classCount = manifest.output.layout === "NCHW" ? dims[1] : dims[3];
  if (dims.length !== 4 || dims[0] !== 1 || typeof outputWidth !== "number" || typeof outputHeight !== "number" || typeof classCount !== "number" || !Number.isInteger(outputWidth) || !Number.isInteger(outputHeight) || !Number.isInteger(classCount) || outputWidth < 1 || outputHeight < 1 || outputWidth > 2048 || outputHeight > 2048 || classCount < 1) {
    throw new Error("Unsupported model output. Expected a batch-1 4D segmentation tensor.");
  }
  const expectedValues = manifest.output.kind === "class-map" ? outputWidth * outputHeight : outputWidth * outputHeight * classCount;
  if (data.length !== expectedValues) throw new Error(`Invalid model output size: expected ${expectedValues} values, received ${data.length}.`);
  for (let i = 0; i < data.length; i++) if (!Number.isFinite(Number(data[i]))) throw new Error(`Model output contains a non-finite value at index ${i}.`);
  if (manifest.output.kind === "class-map" && classCount !== 1) throw new Error("Class-map output must contain exactly one channel.");
  const labels = new Uint16Array(outputWidth * outputHeight);
  const confidence = new Float32Array(outputWidth * outputHeight);
  for (let pixel = 0; pixel < labels.length; pixel++) {
    let bestClass = 0;
    let bestValue = -Infinity;
    let secondPassSum = 0;
    for (let classId = 0; classId < classCount; classId++) {
      const index = manifest.output.kind === "class-map"
        ? pixel
        : manifest.output.layout === "NCHW"
          ? classId * labels.length + pixel
          : pixel * classCount + classId;
      const value = Number(data[index] ?? 0);
      if (manifest.output.kind === "class-map") {
        if (Math.abs(value - Math.round(value)) > 1e-4) throw new Error(`Class-map output contains a non-integer class ID at pixel ${pixel}.`);
        bestClass = Math.round(value);
        if (!manifest.classes.some(item => item.id === bestClass)) throw new Error(`Model returned unknown class ID ${bestClass}.`);
        bestValue = 1;
        break;
      }
      if (value > bestValue) { bestValue = value; bestClass = classId; }
    }
    if (manifest.output.kind === "logits") {
      for (let classId = 0; classId < classCount; classId++) {
        const index = manifest.output.layout === "NCHW" ? classId * labels.length + pixel : pixel * classCount + classId;
        secondPassSum += Math.exp(Math.max(-30, Math.min(30, Number(data[index] ?? 0) - bestValue)));
      }
      confidence[pixel] = 1 / Math.max(1, secondPassSum);
    } else confidence[pixel] = 1;
    labels[pixel] = bestClass;
  }
  return { width: outputWidth, height: outputHeight, labels, confidence };
};

const resizeMask = (mask: Uint8Array, fromWidth: number, fromHeight: number, toWidth: number, toHeight: number) => {
  const result = new Uint8Array(toWidth * toHeight);
  for (let y = 0; y < toHeight; y++) for (let x = 0; x < toWidth; x++) {
    const sx = Math.min(fromWidth - 1, Math.floor((x + .5) * fromWidth / toWidth));
    const sy = Math.min(fromHeight - 1, Math.floor((y + .5) * fromHeight / toHeight));
    result[y * toWidth + x] = mask[sy * fromWidth + sx];
  }
  return result;
};

/** Loads a user-supplied ONNX segmentation model. Model weights are never uploaded. */
export async function runOnnxSegmentation(
  modelFile: Blob,
  image: ImageData,
  manifest: OnnxSegmentationManifest,
  provider: "wasm" | "webgpu" = "wasm",
): Promise<ModelSegmentation> {
  const totalStarted = performance.now();
  validateManifest(manifest);
  if (!Number.isInteger(image.width) || !Number.isInteger(image.height) || image.width < 1 || image.height < 1 || image.data.length !== image.width * image.height * 4) throw new Error("Source image data dimensions are invalid.");
  if (modelFile.size === 0 || modelFile.size > 250 * 1024 * 1024) throw new Error("Model file must be between 1 byte and 250 MB.");
  const hardwareThreads = typeof navigator !== "undefined" ? Math.max(1, navigator.hardwareConcurrency || 2) : 2;
  const wasmThreads = provider === "wasm" ? (typeof crossOriginIsolated !== "undefined" && crossOriginIsolated ? Math.max(1, Math.min(4, Math.floor(hardwareThreads / 2))) : 1) : null;
  if (wasmThreads !== null) ort.env.wasm.numThreads = wasmThreads;
  const sessionStarted = performance.now();
  const session = await ort.InferenceSession.create(await modelFile.arrayBuffer(), {
    executionProviders: provider === "webgpu" ? ["webgpu", "wasm"] : ["wasm"],
  });
  const sessionCreationMs = performance.now() - sessionStarted;
  try {
    const inputName = manifest.input.name ?? session.inputNames[0];
    const outputName = manifest.output.name ?? session.outputNames[0];
    if (!session.inputNames.includes(inputName)) throw new Error(`Model input "${inputName}" was not found. Available: ${session.inputNames.join(", ")}`);
    if (!session.outputNames.includes(outputName)) throw new Error(`Model output "${outputName}" was not found. Available: ${session.outputNames.join(", ")}`);
    const inputMetadata = session.inputMetadata.find(item => item.name === inputName);
    const inputDims = inputMetadata && inputMetadata.isTensor ? inputMetadata.shape : undefined;
    const expectedInput = manifest.input.layout === "NCHW"
      ? [1, 3, manifest.input.height, manifest.input.width]
      : [1, manifest.input.height, manifest.input.width, 3];
    if (inputDims && inputDims.length === 4 && inputDims.some((dim: number | string, index: number) => typeof dim === "number" && dim > 0 && dim !== expectedInput[index])) {
      throw new Error(`Manifest input shape does not match the ONNX model. Expected [${expectedInput.join(", ")}], model declares [${inputDims.join(", ")}].`);
    }
    const preprocessingStarted = performance.now();
    const inputTensor = toInputTensor(image, manifest);
    const preprocessingMs = performance.now() - preprocessingStarted;
    const inferenceStarted = performance.now();
    const result = await session.run({ [inputName]: inputTensor });
    const inferenceMs = performance.now() - inferenceStarted;
    const postprocessStarted = performance.now();
    const output = result[outputName];
    if (!output) throw new Error("The model did not return the configured output tensor.");
    if (manifest.output.kind === "logits") {
      const channelCount = manifest.output.layout === "NCHW" ? output.dims[1] : output.dims[3];
      if (channelCount !== manifest.classes.length) throw new Error(`Manifest defines ${manifest.classes.length} classes, but ONNX output contains ${channelCount} channels.`);
    }
    const decoded = decodeOutput(output.data as ArrayLike<number>, output.dims, manifest);
    const classLabels = new Map(manifest.classes.map(item => [item.id, item.label]));
    const makeMask = (accepted: SemanticLabel[]) => {
      const raw = new Uint8Array(decoded.labels.length);
      for (let i = 0; i < raw.length; i++) raw[i] = accepted.includes(classLabels.get(decoded.labels[i]) ?? "other") ? 1 : 0;
      return resizeMask(raw, decoded.width, decoded.height, image.width, image.height);
    };
    const foreground = makeMask(["foreground", "hair", "clothing", "accessory", "skin", "face"]);
    const hair = makeMask(["hair"]);
    const clothing = makeMask(["clothing"]);
    const accessories = makeMask(["accessory"]);
    const labels = new Uint16Array(image.width * image.height);
    const confidence = new Float32Array(image.width * image.height);
    for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
      const sx = Math.min(decoded.width - 1, Math.floor((x + .5) * decoded.width / image.width));
      const sy = Math.min(decoded.height - 1, Math.floor((y + .5) * decoded.height / image.height));
      const sourceIndex = sy * decoded.width + sx;
      const targetIndex = y * image.width + x;
      labels[targetIndex] = decoded.labels[sourceIndex];
      confidence[targetIndex] = decoded.confidence[sourceIndex];
    }
    const classPixelCounts: Record<SemanticLabel, number> = {
      background: 0, foreground: 0, hair: 0, clothing: 0,
      accessory: 0, skin: 0, face: 0, other: 0,
    };
    for (const classId of labels) {
      const semanticLabel = classLabels.get(classId) ?? "other";
      classPixelCounts[semanticLabel]++;
    }
    const confidenceKind = manifest.output.kind === "logits" ? "softmax" : "unavailable";
    const meanConfidence = confidenceKind === "softmax"
      ? confidence.reduce((sum, value) => sum + value, 0) / confidence.length
      : null;
    const lowConfidenceFraction = confidenceKind === "softmax"
      ? confidence.filter(value => value < 0.6).length / confidence.length
      : null;
    return {
      backend: provider,
      width: image.width, height: image.height, labels, confidence, foreground, hair, clothing, accessories,
      model: { id: manifest.id, version: manifest.version, inputName, outputName },
      diagnostics: { confidenceKind, meanConfidence, lowConfidenceFraction, classPixelCounts, performance: { sessionCreationMs, preprocessingMs, inferenceMs, postprocessMs: performance.now() - postprocessStarted, totalMs: performance.now() - totalStarted, wasmThreads } },
    };
  } finally {
    await session.release();
  }
}
