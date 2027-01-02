#!/usr/bin/env node
/**
 * Apply independent annotation review records to a dataset manifest.
 * Approval requires every checklist item to be true and reviewer != annotator.
 */
import { readFile, writeFile, readdir, realpath, rename } from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const manifestPath = path.resolve(option("--manifest", "dataset/manifest.json"));
const reviewDir = path.resolve(option("--reviews", "dataset/reviews"));
const dryRun = args.includes("--dry-run");
const requiredChecks = [
  "permission_scope_confirmed",
  "no_personal_information",
  "paired_skin_and_model_match",
  "mask_dimensions_match_reference",
  "semantic_classes_consistent",
  "ambiguous_pixels_ignored",
  "class_contract_matches_training_config",
  "source_group_isolated_to_one_split",
];

const fail = (message) => { console.error("ERROR: " + message); process.exitCode = 1; };
let manifest;
try {
  manifest = JSON.parse(await readFile(manifestPath, "utf8"));
} catch (error) {
  fail("Cannot read manifest: " + error.message);
}
if (process.exitCode) process.exit(1);
if (!manifest || !Array.isArray(manifest.samples)) {
  fail("Manifest must contain a samples array.");
  process.exit(1);
}

let reviewRoot;
try {
  reviewRoot = await realpath(reviewDir);
} catch {
  fail("Review directory does not exist: " + reviewDir);
  process.exit(1);
}
const entries = (await readdir(reviewRoot, { withFileTypes: true }))
  .filter((entry) => entry.isFile() && /^sample-[A-Za-z0-9][A-Za-z0-9._-]{1,79}\.review\.json$/.test(entry.name))
  .sort((a, b) => a.name.localeCompare(b.name));
if (!entries.length) {
  fail("No sample-<id>.review.json files found.");
  process.exit(1);
}

const sampleById = new Map(manifest.samples.map((sample) => [sample.id, sample]));
const seen = new Set();
const updates = [];
for (const entry of entries) {
  const filePath = path.join(reviewRoot, entry.name);
  let review;
  try {
    review = JSON.parse(await readFile(filePath, "utf8"));
  } catch (error) {
    fail(entry.name + ": invalid JSON (" + error.message + ")");
    continue;
  }
  const id = review?.sample_id;
  if (typeof id !== "string" || !/^([A-Za-z0-9][A-Za-z0-9._-]{1,79})$/.test(id)) {
    fail(entry.name + ": invalid sample_id");
    continue;
  }
  if (entry.name !== "sample-" + id + ".review.json") {
    fail(entry.name + ": filename must match sample_id");
    continue;
  }
  if (seen.has(id)) {
    fail("Duplicate review for sample " + id);
    continue;
  }
  seen.add(id);
  const sample = sampleById.get(id);
  if (!sample) {
    fail(entry.name + ": sample does not exist in manifest");
    continue;
  }
  if (!["in_progress", "reviewed"].includes(sample.annotations?.status)) {
    fail(id + ": only in_progress/reviewed samples can be reviewed");
    continue;
  }
  if (!review.annotator_id || !review.reviewer_id || review.annotator_id === review.reviewer_id) {
    fail(id + ": reviewer_id must be present and different from annotator_id");
    continue;
  }
  if (!review.checks || typeof review.checks !== "object") {
    fail(id + ": checks object is required");
    continue;
  }
  const missing = requiredChecks.filter((key) => review.checks[key] !== true);
  if (!["approved", "rejected", "pending"].includes(review.decision)) {
    fail(id + ": decision must be approved, rejected, or pending");
    continue;
  }
  if (review.decision === "approved" && missing.length) {
    fail(id + ": cannot approve; failed checks: " + missing.join(", "));
    continue;
  }
  if (review.decision === "pending") {
    console.log("PENDING " + id + ": no manifest change");
    continue;
  }
  updates.push({
    sample,
    id,
    status: review.decision === "approved" ? "approved" : "reviewed",
    reviewer: review.reviewer_id,
    notes: typeof review.notes === "string" ? review.notes : "",
  });
}

if (process.exitCode) {
  console.error("Review application aborted; manifest was not modified.");
  process.exit(1);
}
for (const update of updates) {
  update.sample.annotations.status = update.status;
  update.sample.annotations.reviewer = update.reviewer;
  if (update.notes) update.sample.annotations.notes = update.notes;
}
if (!dryRun && updates.length) {
  const tempPath = manifestPath + ".review-tmp";
  await writeFile(tempPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  await rename(tempPath, manifestPath);
}
console.log(JSON.stringify({
  status: dryRun ? "dry_run" : "applied",
  reviews_read: entries.length,
  approved: updates.filter((item) => item.status === "approved").length,
  rejected: updates.filter((item) => item.status === "reviewed").length,
  pending: entries.length - updates.length,
  manifest_written: !dryRun && updates.length > 0,
}, null, 2));
