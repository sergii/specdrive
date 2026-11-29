# Walkthrough artifact protocol - independent experimental preview

This directory contains the wire contract, structural schema, metadata-only fixture, portable acceptance vectors and the canonical dependency-free Node/Ruby metadata readers. It contains no test execution engine, Viewer, producer framework, renderer or hosting service. The wire format remains `domstride.walkthrough`, schema_version 1. This is not a stable release or a registered package.

## Implement a producer

1. Capture evidence only from a completed, verified scenario. Use an independently sourced variant for each distinct application workflow or renderer. Do not infer unseen states.
2. Write a local bundle containing walkthrough.json and an assets directory. Use generated relative assets/<id>.png or assets/<id>.html filenames, declared byte counts and lowercase SHA-256 of exact bytes.
3. Use semantic IDs to identify corresponding steps across variants. Step and semantic IDs must be unique within their variant; variant IDs must be unique within the guide. Missing evidence is explicitly null and must not have a target. PNG targets are normalized point coordinates; DOM targets are marker identifiers.
4. Validate the final manifest before making the bundle available. Unknown versions and unsupported evidence kinds are rejected. Additive metadata must not change interpretation by an older consumer.
5. A consumer must separately verify actual local regular files, bounds and hashes. Metadata validation is not asset validation, HTML sanitization, proof of authenticity or privacy review.

## Validation profile

JSON Schema Draft 2020-12 describes structure. Runtime readers additionally enforce valid UTF-8 without BOM, unique decoded JSON keys, Unicode scalar strings, finite numbers with magnitude at most 9007199254740991, at most 64 nested containers, and the 256 KiB raw manifest budget. Use strings for exact decimal and large integer metadata. Metadata validators also enforce UTF-8 byte limits, semantic uniqueness, repeated asset consistency and aggregate budgets. PNG: 8 MiB each; DOM: 256 KiB each; total unique declared assets: 32 MiB; 16 variants; 100 steps per variant. Structural schema acceptance alone is insufficient. The metadata fixture contains placeholder hashes and no actual media; it must not be treated as playable evidence.

Node 22+ example (from this directory):

    node -e 'const fs=require("node:fs"); const {parseWalkthroughJSON}=require("./node/parse_walkthrough.cjs"); const {validateWalkthrough}=require("./node/validate_walkthrough.cjs"); console.log(validateWalkthrough(parseWalkthroughJSON(fs.readFileSync("fixtures/walkthrough-v1.metadata.json"))))'

Ruby 3.3+ example:

    ruby -r ./ruby/parse_walkthrough -r ./ruby/validate_walkthrough -e 'p WalkthroughMetadata.validate!(WalkthroughJSON.parse(File.binread("fixtures/walkthrough-v1.metadata.json")))'

Conformance vectors: read fixtures/conformance.json, clone its base fixture for each case, apply each edit by traversing the path array (numeric segments index arrays), and assign its value. Serialize as compact JSON. For a raw_append case instead append a comma and the supplied raw member before the final closing object brace. Run both raw parsing and metadata validation; acceptance must equal accept. These nine vectors are a small portable subset of the repository test suites, not a formal proof.

## Version policy and distribution

Consumer releases are independent of wire versions. Unknown additive fields may be ignored if they do not alter existing semantics. New required fields, incompatible media or incompatible semantics require a new schema version and explicit compatibility support. This experimental profile may still tighten acceptance before stable release; no migration or public release promise. manifest.json lists SHA-256 and sizes of all distributed source files, not a signature. No automatic registry publication. Review synthetic data before sharing; actual production evidence can contain secrets.
