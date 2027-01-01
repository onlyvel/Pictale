#!/usr/bin/env node
import { readFile } from "node:fs/promises";

const file = process.argv[2] ?? "dataset/contribution-intake.example.json";
const errors = [];
const allowedBasis = new Set(["created_by_contributor", "explicit_permission", "public_domain", "approved_license"]);
const safeId = /^[A-Za-z0-9][A-Za-z0-9._-]{2,79}$/;
const emailLike = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const phoneLike = /(?:\+?\d[\s().-]*){8,}/;
let intake;
try { intake = JSON.parse(await readFile(file, "utf8")); }
catch (error) { console.error(`Cannot read intake file: ${error.message}`); process.exit(1); }

if (!intake || typeof intake !== "object" || !Array.isArray(intake.contributions)) errors.push("contributions must be an array");
const ids = new Set();
for (const [index, item] of (intake.contributions ?? []).entries()) {
  const label = `contributions[${index}]`;
  if (!item || typeof item !== "object") { errors.push(`${label} must be an object`); continue; }
  for (const key of ["contributionId", "contributorId", "sourceGroupId"]) {
    if (typeof item[key] !== "string" || !safeId.test(item[key])) errors.push(`${label}.${key} must be an opaque non-personal ID`);
  }
  if (item.contributionId && ids.has(item.contributionId)) errors.push(`${label}.contributionId is duplicated`);
  ids.add(item.contributionId);
  if (!Array.isArray(item.assetIds) || item.assetIds.length === 0 || new Set(item.assetIds).size !== item.assetIds.length) errors.push(`${label}.assetIds must be a non-empty unique array`);
  for (const assetId of item.assetIds ?? []) if (typeof assetId !== "string" || !safeId.test(assetId)) errors.push(`${label} contains an invalid asset ID`);
  const permission = item.permission ?? {};
  if (!allowedBasis.has(permission.basis)) errors.push(`${label}.permission.basis is not recognized`);
  if (permission.trainingAllowed !== true || permission.evaluationAllowed !== true) errors.push(`${label} must explicitly allow both training and evaluation`);
  if (typeof permission.evidenceRef !== "string" || !safeId.test(permission.evidenceRef)) errors.push(`${label}.permission.evidenceRef must be an opaque reference to privately held evidence`);
  if (typeof permission.sourceDescription !== "string" || permission.sourceDescription.trim().length < 3) errors.push(`${label}.permission.sourceDescription is required`);
  const attestation = item.attestation ?? {};
  for (const key of ["rightsConfirmed", "noPersonalData", "trainingScopeAccepted"]) if (attestation[key] !== true) errors.push(`${label}.attestation.${key} must be explicitly confirmed`);
  if (!["pending", "approved", "rejected"].includes(item.reviewStatus)) errors.push(`${label}.reviewStatus is invalid`);
  if (item.reviewStatus === "approved" && (!item.reviewerId || !safeId.test(item.reviewerId))) errors.push(`${label} approved contribution requires an opaque reviewerId`);
  if (item.reviewerId && !safeId.test(item.reviewerId)) errors.push(`${label}.reviewerId must be opaque`);
  for (const [key, value] of Object.entries(item)) {
    if (typeof value === "string" && (emailLike.test(value) || phoneLike.test(value))) errors.push(`${label}.${key} appears to contain personal contact information`);
  }
  if (typeof permission.sourceDescription === "string" && (emailLike.test(permission.sourceDescription) || phoneLike.test(permission.sourceDescription))) errors.push(`${label}.permission.sourceDescription appears to contain personal contact information`);
  if (typeof item.notes === "string" && (emailLike.test(item.notes) || phoneLike.test(item.notes))) errors.push(`${label}.notes appears to contain personal contact information`);
}
const report = { status: errors.length ? "invalid" : "valid", contributions: intake.contributions?.length ?? 0, errors };
console.log(JSON.stringify(report, null, 2));
if (errors.length) process.exit(1);
