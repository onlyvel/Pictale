#!/usr/bin/env node
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const script = path.join(repo, "scripts/apply-annotation-reviews.mjs");
const required = [
  "permission_scope_confirmed", "no_personal_information", "paired_skin_and_model_match",
  "mask_dimensions_match_reference", "semantic_classes_consistent", "ambiguous_pixels_ignored",
  "class_contract_matches_training_config", "source_group_isolated_to_one_split",
];
const tmp = await mkdtemp(path.join(os.tmpdir(), "pictale-review-"));
try {
  const reviews = path.join(tmp, "reviews");
  await mkdir(reviews);
  const manifestPath = path.join(tmp, "manifest.json");
  const sample = { id: "sample-001", annotations: { status: "in_progress" } };
  await writeFile(manifestPath, JSON.stringify({ dataset: "test", version: "1", samples: [sample] }));
  const base = {
    template_version: "1.0.0",
    sample_id: "sample-001",
    annotator_id: "annotator-a",
    reviewer_id: "reviewer-b",
    checks: Object.fromEntries(required.map((key) => [key, true])),
    decision: "approved",
    notes: "independent review",
  };
  const reviewPath = path.join(reviews, "sample-sample-001.review.json");
  const run = () => spawnSync(process.execPath, [script, "--manifest", manifestPath, "--reviews", reviews], { encoding: "utf8" });

  await writeFile(reviewPath, JSON.stringify(base));
  let result = run();
  assert.equal(result.status, 0, result.stderr);
  let manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  assert.equal(manifest.samples[0].annotations.status, "approved");
  assert.equal(manifest.samples[0].annotations.reviewer, "reviewer-b");

  manifest.samples[0].annotations.status = "in_progress";
  delete manifest.samples[0].annotations.reviewer;
  await writeFile(manifestPath, JSON.stringify(manifest));
  const incomplete = { ...base, checks: { ...base.checks, semantic_classes_consistent: false } };
  await writeFile(reviewPath, JSON.stringify(incomplete));
  result = run();
  assert.notEqual(result.status, 0, "incomplete approval must fail");
  manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  assert.equal(manifest.samples[0].annotations.status, "in_progress", "failed batch must not mutate manifest");

  const samePerson = { ...base, reviewer_id: base.annotator_id };
  await writeFile(reviewPath, JSON.stringify(samePerson));
  result = run();
  assert.notEqual(result.status, 0, "self-review must fail");

  const pending = { ...base, decision: "pending" };
  await writeFile(reviewPath, JSON.stringify(pending));
  result = run();
  assert.equal(result.status, 0, result.stderr);
  manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  assert.equal(manifest.samples[0].annotations.status, "in_progress", "pending review must not mutate manifest");
  console.log("Annotation review workflow tests passed.");
} finally {
  await rm(tmp, { recursive: true, force: true });
}
