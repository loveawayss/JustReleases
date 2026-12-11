import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  loadDocuments,
  validateDocuments,
  validateRepository,
  verifyProductSignature,
} from "../scripts/validate-manifests.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

function validDocuments() {
  return structuredClone(loadDocuments(root));
}

test("accepts the repository contract", () => {
  assert.doesNotThrow(() => validateRepository(root));
});

test("Just HUB may omit release notes but not contain blank entries", () => {
  const documents = validDocuments();
  documents.products.justhub.notes = [];
  documents.updateInfo.notes = [];
  documents.signedUpdateInfo.notes = [];
  assert.doesNotThrow(() => validateDocuments(documents));
  documents.products.justhub.notes = [" "];
  assert.throws(() => validateDocuments(documents), /invalid notes/);
});

test("product signatures reject altered manifest bytes and signatures", () => {
  const body = fs.readFileSync(new URL("../products/justfree.json", import.meta.url), "utf8");
  const signature = fs.readFileSync(new URL("../products/justfree.json.sig", import.meta.url), "utf8");
  assert.doesNotThrow(() => verifyProductSignature(body, signature));
  assert.throws(() => verifyProductSignature(`${body}\n`, signature),
    /cryptographic verification failed/);
  const changed = `${signature[0] === "A" ? "B" : "A"}${signature.trim().slice(1)}`;
  assert.throws(() => verifyProductSignature(body, changed),
    /cryptographic verification failed/);
});

test("rejects an unknown product", () => {
  const documents = validDocuments();
  documents.catalog.products.push({
    id: "unknown",
    name: "Unknown",
    manifest: "products/unknown.json",
    channels: ["stable"],
  });
  assert.throws(() => validateDocuments(documents), /product count/);
});

test("rejects an unsupported schema", () => {
  const documents = validDocuments();
  documents.products.justhub.schemaVersion = 2;
  assert.throws(() => validateDocuments(documents), /schemaVersion/);
});

test("rejects SemVer with leading zeroes", () => {
  const documents = validDocuments();
  documents.products.justfree.version = "01.0.3";
  assert.throws(() => validateDocuments(documents), /invalid SemVer/);
});

test("rejects a deceptive download host", () => {
  const documents = validDocuments();
  const deceptive = documents.products.justhub.artifacts[0].downloadUrl.replace(
    "github.com/",
    "github.com.example/",
  );
  documents.products.justhub.artifacts[0].downloadUrl = deceptive;
  documents.updateInfo.downloadUrl = deceptive;
  assert.throws(() => validateDocuments(documents), /invalid host/);
});

test("rejects a release path that is not bound to the version", () => {
  const documents = validDocuments();
  const invalid =
    documents.products.justfree.artifacts[0].downloadUrl.replace(
      `justfree-v${documents.products.justfree.version}`,
      "justfree-v9.9.9",
    );
  documents.products.justfree.artifacts[0].downloadUrl = invalid;
  assert.throws(() => validateDocuments(documents), /download path mismatch/);
});

test("rejects encoded release paths", () => {
  const documents = validDocuments();
  documents.products.justfree.releaseUrl =
    "https://github.com/loveawayss/JustReleases/releases/tag%2Fjustfree-v1.0.3";
  assert.throws(() => validateDocuments(documents), /release path mismatch/);
});

test("rejects unsafe or unexpected file names", () => {
  const documents = validDocuments();
  documents.products.justhub.artifacts[0].fileName = "../JustHUBInstaller.exe";
  assert.throws(() => validateDocuments(documents), /unexpected file name/);
});

test("rejects remote process arguments", () => {
  const documents = validDocuments();
  documents.products.justhub.artifacts[0].arguments = ["/unsafe"];
  assert.throws(
    () => validateDocuments(documents),
    /unexpected or missing fields/,
  );
});

test("rejects inconsistent legacy update metadata", () => {
  const documents = validDocuments();
  documents.updateInfo.sha256 = "0".repeat(64);
  assert.throws(() => validateDocuments(documents), /SHA-256 mismatch/);
});

test("legacy Just HUB manifest has no signature field", () => {
  const documents = validDocuments();
  documents.updateInfo.signature = documents.signedUpdateInfo.signature;
  assert.throws(() => validateDocuments(documents), /unexpected or missing fields/);
});

test("rejects an altered Just HUB update signature", () => {
  const documents = validDocuments();
  documents.signedUpdateInfo.signature = "A" + documents.signedUpdateInfo.signature.slice(1);
  assert.throws(() => validateDocuments(documents), /cryptographic verification failed/);
});

test("rejects mismatched signed and legacy Just HUB manifests", () => {
  const documents = validDocuments();
  documents.signedUpdateInfo.notes = ["different notes"];
  assert.throws(() => validateDocuments(documents), /notes mismatch/);
});
