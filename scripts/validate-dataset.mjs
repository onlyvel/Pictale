#!/usr/bin/env node
import { readFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const manifestPath = path.resolve(process.argv[2] ?? "dataset/manifest.json");
const root = path.dirname(manifestPath);
const errors = [];
const warnings = [];
const allowedMime = new Set(["image/png", "image/jpeg", "image/webp"]);
const allowedPermissions = new Set(["created_by_contributor", "explicit_permission", "public_domain", "approved_license"]);
const required = (value, label) => {
  if (value === undefined || value === null || value === "") errors.push(`${label} is required`);
};
const validateAsset = async (asset, label) => {
  if (!asset || typeof asset !== "object") { errors.push(`${label} must be an asset object`); return; }
  required(asset.path, `${label}.path`);
  required(asset.mimeType, `${label}.mimeType`);
  if (!asset.path) return;
  if (path.isAbsolute(asset.path) || asset.path.split(/[\\/]/).includes("..")) errors.push(`${label}.path must stay inside the dataset directory`);
  if (!allowedMime.has(asset.mimeType)) errors.push(`${label}.mimeType is unsupported`);
  try { await access(path.resolve(root, asset.path)); } catch { errors.push(`${label} file does not exist: ${asset.path}`); }
  if (asset.sha256 && !/^[a-f0-9]{64}$/.test(asset.sha256)) errors.push(`${label}.sha256 must be a lowercase SHA-256 digest`);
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
const splitCounts = { train: 0, validation: 0, test: 0 };
for (const [index, sample] of (manifest.samples ?? []).entries()) {
  const label = `samples[${index}]`;
  required(sample.id, `${label}.id`);
  if (ids.has(sample.id)) errors.push(`${label}.id duplicates "${sample.id}"`);
  ids.add(sample.id);
  if (!["Classic", "Slim"].includes(sample.model)) errors.push(`${label}.model must be Classic or Slim`);
  if (!["train", "validation", "test"].includes(sample.split)) errors.push(`${label}.split is invalid`);
  else splitCounts[sample.split]++;
  await validateAsset(sample.image, `${label}.image`);
  await validateAsset(sample.skin, `${label}.skin`);
  required(sample.license?.name, `${label}.license.name`);
  required(sample.license?.source, `${label}.license.source`);
  if (!allowedPermissions.has(sample.license?.permission)) errors.push(`${label}.license.permission is missing or not approved`);
  if (!["unannotated", "in_progress", "reviewed", "approved"].includes(sample.annotations?.status)) errors.push(`${label}.annotations.status is invalid`);
  for (const [regionIndex, region] of (sample.annotations?.regions ?? []).entries()) {
    for (const key of ["x", "y", "width", "height"]) if (typeof region[key] !== "number" || region[key] < 0 || region[key] > 1 || ((key === "width" || key === "height") && region[key] === 0)) errors.push(`${label}.annotations.regions[${regionIndex}].${key} must be within normalized 0..1 bounds`);
  }
  if (sample.annotations?.segmentation) await validateAsset(sample.annotations.segmentation, `${label}.annotations.segmentation`);
  if (sample.annotations?.status === "approved" && !sample.annotations?.reviewer) errors.push(`${label} approved annotations require a reviewer`);
}
if (manifest.samples?.length && !splitCounts.train) warnings.push("No training samples are assigned yet.");
if (manifest.samples?.length && !splitCounts.validation) warnings.push("No validation split is assigned yet.");
if (manifest.samples?.length && !splitCounts.test) warnings.push("No test split is assigned yet.");
if (warnings.length) for (const warning of warnings) console.warn(`WARN: ${warning}`);
if (errors.length) {
  for (const error of errors) console.error(`ERROR: ${error}`);
  console.error(`Dataset validation failed with ${errors.length} error(s).`);
  process.exit(1);
}
console.log(`Dataset manifest valid: ${manifest.samples.length} sample(s).`);
console.log(`Splits — train: ${splitCounts.train}, validation: ${splitCounts.validation}, test: ${splitCounts.test}`);
