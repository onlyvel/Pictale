#!/usr/bin/env node
/**
 * Import Semantic Annotation Studio exports into a dataset directory.
 * Exported samples remain in_progress; this tool never approves annotations.
 */
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const valueAfter = (flag) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
};
const root = path.resolve(valueAfter("--root") ?? "dataset");
const manifestPath = path.join(root, "manifest.json");
const bundleArgs = args.filter((arg, index) => !arg.startsWith("--") && args[index - 1] !== "--root");
if (!bundleArgs.length) {
  console.error("Usage: node scripts/import-annotation-bundles.mjs [--root dataset-dir] <bundle-dir> [bundle-dir ...]");
  process.exit(2);
}
const hashFile = async (file) => createHash("sha256").update(await readFile(file)).digest("hex");
const safeAssetPath = (assetPath, expectedDir) => {
  if (typeof assetPath !== "string" || path.isAbsolute(assetPath) || assetPath.split(/[\\/]/).includes("..")) {
    throw new Error("Asset path must be a safe relative path.");
  }
  const normalized = assetPath.replaceAll("\\", "/");
  if (!normalized.startsWith(expectedDir + "/")) throw new Error(`Asset path must be inside ${expectedDir}/.`);
  return normalized;
};

let manifest;
try {
  manifest = JSON.parse(await readFile(manifestPath, "utf8"));
} catch (error) {
  console.error(`Cannot read dataset manifest at ${manifestPath}: ${error.message}`);
  process.exit(1);
}
if (!manifest || !Array.isArray(manifest.samples)) {
  console.error("Dataset manifest must contain a samples array.");
  process.exit(1);
}
const existingIds = new Set(manifest.samples.map((sample) => sample.id));
const imported = [];
const planned = new Map();

for (const bundleDirArg of bundleArgs) {
  const bundleDir = path.resolve(bundleDirArg);
  const entries = (await readdir(bundleDir, { withFileTypes: true })).filter((entry) => entry.isFile() && /^sample-[A-Za-z0-9][A-Za-z0-9._-]{1,79}\.json$/.test(entry.name));
  if (!entries.length) throw new Error(`No sample-<id>.json export found in ${bundleDir}`);
  for (const entry of entries) {
    const record = JSON.parse(await readFile(path.join(bundleDir, entry.name), "utf8"));
    if (!record || typeof record.id !== "string" || !/^([A-Za-z0-9][A-Za-z0-9._-]{1,79})$/.test(record.id)) {
      throw new Error(`Invalid sample ID in ${entry.name}`);
    }
    if (existingIds.has(record.id)) throw new Error(`Sample ID already exists: ${record.id}`);
    if (record.annotations?.status !== "in_progress") {
      throw new Error(`Sample ${record.id} must be in_progress when imported; approval is a separate review step.`);
    }
    if (!["Classic", "Slim"].includes(record.model) || !["train", "validation", "test"].includes(record.split)) {
      throw new Error(`Sample ${record.id} has an invalid model or split.`);
    }
    if (!record.sourceGroupId || !record.license?.source || !["created_by_contributor", "explicit_permission", "public_domain", "approved_license"].includes(record.license?.permission)) {
      throw new Error(`Sample ${record.id} is missing source-group or permission metadata.`);
    }
    const assets = [
      [record.image, "images"],
      [record.skin, "skins"],
      [record.annotations?.segmentation, "masks"],
    ];
    for (const [asset, expectedDir] of assets) {
      if (!asset?.path || !asset?.mimeType) throw new Error(`Sample ${record.id} is missing a required ${expectedDir} asset.`);
      const destination = safeAssetPath(asset.path, expectedDir);
      const sourceName = path.basename(destination);
      const sourcePath = path.join(bundleDir, sourceName);
      const digest = await hashFile(sourcePath).catch(() => { throw new Error(`Missing exported asset ${sourceName} in ${bundleDir}`); });
      if (planned.has(destination)) throw new Error(`Two exports target the same asset path: ${destination}`);
      planned.set(destination, { sourcePath, destination, digest, asset });
    }
    imported.push(record);
    existingIds.add(record.id);
  }
}

for (const item of planned.values()) {
  const destinationPath = path.join(root, item.destination);
  await mkdir(path.dirname(destinationPath), { recursive: true });
  try {
    const existingDigest = await hashFile(destinationPath);
    if (existingDigest !== item.digest) throw new Error(`Refusing to overwrite different asset: ${item.destination}`);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await copyFile(item.sourcePath, destinationPath);
  }
  item.asset.sha256 = item.digest;
}
manifest.samples.push(...imported);
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log(JSON.stringify({
  status: "imported",
  samples: imported.map((sample) => sample.id),
  imported_count: imported.length,
  assets_verified: planned.size,
  annotations_approved: 0,
  next_step: "Run npm run validate:dataset -- " + manifestPath + " and complete independent review before changing annotation status to approved."
}, null, 2));
