# PICTALE — Contributor Intake & Permission Gate (P3.17)

## Purpose

P3.17 establishes a repeatable intake process for real-world character-reference data. It does not manufacture or scrape a dataset. Contributors must submit only assets they created or have explicit permission to provide for both model training and evaluation.

## Intake record

Start from `dataset/contribution-intake.example.json`. Each contribution records:
- opaque contributor, contribution, source-group, and asset IDs;
- the permission basis and a short provenance description;
- explicit training and evaluation permission;
- a reference code for evidence stored privately;
- contributor attestations covering rights, absence of personal data, and training scope;
- independent review status and reviewer ID.

Do not put names, email addresses, phone numbers, social handles, consent documents, private messages, or other personal information in the repository. Store permission evidence outside Git in access-controlled storage. `evidenceRef` is only an opaque lookup code; the automated validator cannot inspect or verify the underlying evidence.

## Review workflow

1. Contributor confirms ownership or permission for the intended training and evaluation use.
2. Intake owner assigns opaque IDs and records the actual permission basis.
3. A reviewer checks the source, permission scope, provenance, and that the assets contain no personal information.
4. Approved assets are copied into the dataset's image/skin/mask folders only after review.
5. Add corresponding sample records to `dataset/manifest.json`, keeping each `sourceGroupId` in one split.
6. Run both intake and dataset validators. The training readiness gate remains mandatory.

A public URL or public download is not, by itself, proof of permission. Do not scrape galleries, social profiles, search results, or community repositories. If permission scope is ambiguous, reject the contribution.

## Validation

```bash
npm run validate:intake -- dataset/contribution-intake.example.json
npm run validate:dataset -- dataset/manifest.json
python training/validate_real_world_readiness.py --manifest dataset/manifest.json --output artifacts/real-world-readiness.json
```

The intake validator checks structure, opaque IDs, required attestations, permission flags, review state, and obvious contact-information patterns. It cannot prove consent, interpret licenses, or guarantee that all personal information has been detected. Human review is mandatory.

## Current dataset status

No real-world contributor dataset is included by this phase. The example file is a template only. Real-world training must remain blocked until actual permission-cleared samples and independently reviewed semantic masks meet the readiness thresholds.
