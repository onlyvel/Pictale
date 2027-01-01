#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import path from "node:path";

const manifestPath = path.resolve(process.argv[2] ?? "dataset/manifest.json");
const root = path.dirname(manifestPath);
const errors = [];
const warnings = [];
const allowedMime = new Set(["image/png", "image/jpeg", "image/webp"]);
const allowedPermissions = new Set(["created_by_contributor", "explicit_permission", "public_domain", "approved_license"]);
const required = (value, label) => {
  if (value === undefined || value === null || value === "") errors.push(`${label} is required`);
};
const inside = (base, target) => target === base || target.startsWith(base + path.sep);

let rootReal;
try {
  rootReal = await realpath(root);
} catch {
  console.error(`Dataset directory does not exist: ${root}`);
  process.exit(1);
}

const assetHashes = new Map();
const matchesMime = (bytes, mime) => {
  if (mime === "image/png") return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  if (mime === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/webp") return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  return false;
};
const validateAsset = async (asset, label, split) => {
  if (!asset || typeof asset !== "object") { errors.push(`${label} must be an asset object`); return; }
  required(asset.path, `${label}.path`);
  required(asset.mimeType, `${label}.mimeType`);
  if (!asset.path) return;
  if (path.isAbsolute(asset.path) || asset.path.split(/[\\/]/).includes("..")) {
    errors.push(`${label}.path must stay inside the dataset directory`);
    return;
  }
  if (!allowedMime.has(asset.mimeType)) errors.push(`${label}.mimeType is unsupported`);
  try {
    const resolved = await realpath(path.resolve(rootReal, asset.path));
    if (!inside(rootReal, resolved)) {
      errors.push(`${label}.path resolves outside the dataset directory`);
      return;
    }
    const bytes = await readFile(resolved);
    if (!matchesMime(bytes, asset.mimeType)) errors.push(`${label} file signature does not match ${asset.mimeType}`);
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (asset.sha256 && !/^[a-f0-9]{64}$/.test(asset.sha256)) {
      errors.push(`${label}.sha256 must be a lowercase SHA-256 digest`);
    } else if (asset.sha256 && asset.sha256 !== digest) {
      errors.push(`${label}.sha256 does not match the file contents`);
    } else if (!asset.sha256) {
      warnings.push(`${label} has no SHA-256 digest; add one for reproducibility`);
    }
    const previousSplit = assetHashes.get(digest);
    if (previousSplit && previousSplit !== split) {
      errors.push(`${label} duplicates an asset used in the ${previousSplit} split`);
    } else assetHashes.set(digest, split);
  } catch {
    errors.push(`${label} file does not exist or cannot be read: ${asset.path}`);
  }
};

let manifest;
try {
  manifest = JSON.parse(await readFile(manifestPath, "utf8"));
} catch (error) {
  console.error(`Cannot read manifest: ${error.message}`);
  process.exit(1);
}

required(manifest.dataset, "dataset");
required(manifest.version, "version");
if (!Array.isArray(manifest.samples)) errors.push("samples must be an array");
const ids = new Set();
const sourceSplits = new Map();
const splitCounts = { train: 0, validation: 0, test: 0 };
for (const [index, sample] of (manifest.samples ?? []).entries()) {
  if (!sample || typeof sample !== "object") { errors.push(`samples[${index}] must be an object`); continue; }
  const label = `samples[${index}]`;
  required(sample.id, `${label}.id`);
  if (sample.id && ids.has(sample.id)) errors.push(`${label}.id duplicates "${sample.id}"`);
  if (sample.id) ids.add(sample.id);
  if (!["Classic", "Slim"].includes(sample.model)) errors.push(`${label}.model must be Classic or Slim`);
  if (!["train", "validation", "test"].includes(sample.split)) errors.push(`${label}.split is invalid`);
  else splitCounts[sample.split]++;
  if (sample.sourceGroupId) {
    const previous = sourceSplits.get(sample.sourceGroupId);
    if (previous && previous !== sample.split) errors.push(`${label}.sourceGroupId "${sample.sourceGroupId}" appears in both ${previous} and ${sample.split} splits`);
    else sourceSplits.set(sample.sourceGroupId, sample.split);
  } else warnings.push(`${label} has no sourceGroupId; cross-split identity leakage cannot be checked`);
  await validateAsset(sample.image, `${label}.image`, sample.split);
  await validateAsset(sample.skin, `${label}.skin`, sample.split);
  required(sample.license?.name, `${label}.license.name`);
  required(sample.license?.source, `${label}.license.source`);
  if (!allowedPermissions.has(sample.license?.permission)) errors.push(`${label}.license.permission is missing or not approved`);
  if (!["unannotated", "in_progress", "reviewed", "approved"].includes(sample.annotations?.status)) errors.push(`${label}.annotations.status is invalid`);
  for (const [regionIndex, region] of (sample.annotations?.regions ?? []).entries()) {
    for (const key of ["x", "y", "width", "height"]) if (typeof region[key] !== "number" || region[key] < 0 || region[key] > 1 || ((key === "width" || key === "height") && region[key] === 0)) errors.push(`${label}.annotations.regions[${regionIndex}].${key} must be within normalized 0..1 bounds`);
    if (typeof region.x === "number" && typeof region.width === "number" && region.x + region.width > 1) errors.push(`${label}.annotations.regions[${regionIndex}] extends beyond the right image boundary`);
    if (typeof region.y === "number" && typeof region.height === "number" && region.y + region.height > 1) errors.push(`${label}.annotations.regions[${regionIndex}] extends beyond the bottom image boundary`);
  }
  if (sample.annotations?.segmentation) await validateAsset(sample.annotations.segmentation, `${label}.annotations.segmentation`, sample.split);
  if (sample.annotations?.status === "approved" && !sample.annotations?.reviewer) errors.push(`${label} approved annotations require a reviewer`);
}
if (manifest.samples?.length && !splitCounts.train) warnings.push("No training samples are assigned yet.");
if (manifest.samples?.length && !splitCounts.validation) warnings.push("No validation split is assigned yet.");
if (manifest.samples?.length && !splitCounts.test) warnings.push("No test split is assigned yet.");
for (const warning of warnings) console.warn(`WARN: ${warning}`);
if (errors.length) {
  for (const error of errors) console.error(`ERROR: ${error}`);
  console.error(`Dataset validation failed with ${errors.length} error(s).`);
  process.exit(1);
}
console.log(`Dataset manifest valid: ${manifest.samples.length} sample(s).`);
console.log(`Splits — train: ${splitCounts.train}, validation: ${splitCounts.validation}, test: ${splitCounts.test}`);
