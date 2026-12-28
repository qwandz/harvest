import test from "node:test";
import assert from "node:assert/strict";
import {
  compareRegesEmployerReference,
  inspectRegesReceiptMetadata,
  inspectRegesResultMetadata,
} from "../src/reges-evidence.js";

// Fictional UUIDs only; no employee records, CNP, account, token or provider request.
const employerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const messageId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const responseId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const other = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const nil = "00000000-0000-0000-0000-000000000000";
const scope = { employerId, messageId };
const receipt = { ...scope, responseId };
const result = { ...receipt, code: "SUCCES", codeType: "SUCCES", relatedResultsExpected: false };

test("compares only normalized non-nil REGES employer references", () => {
  assert.equal(compareRegesEmployerReference(employerId, `{${employerId.toUpperCase()}}`), "reference_matches");
  assert.equal(compareRegesEmployerReference(employerId, other), "reference_mismatch");
  for (const value of [nil, "", 1234, null, {}, employerId + "\n", " " + employerId, `{${employerId}}` + " "]) {
    assert.equal(compareRegesEmployerReference(employerId, value), "reference_unconfirmed");
  }
});

test("synchronous receipt is only queued, never evidence of completion", () => {
  assert.equal(inspectRegesReceiptMetadata(scope, receipt), "queued_only");
  assert.equal(inspectRegesReceiptMetadata(scope, { ...receipt, responseId: nil }), "schema_rejection_reported");
  assert.equal(inspectRegesReceiptMetadata(scope, { ...receipt, responseId: "not-a-guid" }), "receipt_unconfirmed");
});

test("receipt requires exactly the employer and message", () => {
  assert.equal(inspectRegesReceiptMetadata(scope, { ...receipt, employerId: other }), "scope_mismatch");
  assert.equal(inspectRegesReceiptMetadata(scope, { ...receipt, messageId: other }), "scope_mismatch");
  assert.equal(inspectRegesReceiptMetadata(scope, { ...receipt, employerId: null }), "scope_unconfirmed");
  assert.equal(inspectRegesReceiptMetadata({ ...scope, employerId: nil }, receipt), "scope_unconfirmed");
});

test("one associated result distinguishes processing success, warning and failure", () => {
  assert.equal(inspectRegesResultMetadata(receipt, result), "reported_success");
  assert.equal(inspectRegesResultMetadata(receipt, { ...result, codeType: "WARNING" }), "reported_warning");
  assert.equal(inspectRegesResultMetadata(receipt, { ...result, code: "FAIL", codeType: "ERROR" }), "reported_failure");
});

test("related results expected always makes reported success intermediate", () => {
  assert.equal(inspectRegesResultMetadata(receipt, { ...result, relatedResultsExpected: true }), "intermediate_success");
  assert.equal(inspectRegesResultMetadata(receipt, { ...result, codeType: "WARNING", relatedResultsExpected: true }), "intermediate_warning");
  assert.equal(inspectRegesResultMetadata(receipt, { ...result, code: "FAIL", codeType: "ERROR", relatedResultsExpected: true }), "intermediate_failure");
});

test("unknown or inconsistent codes and non-boolean flags fail closed", () => {
  for (const bad of [
    { ...result, code: "SUCCESS" }, { ...result, code: "FAIL" },
    { ...result, codeType: "ERROR" }, { ...result, codeType: null },
    { ...result, relatedResultsExpected: "false" }, { ...result, relatedResultsExpected: null },
  ]) assert.equal(inspectRegesResultMetadata(receipt, bad), "result_unconfirmed");
});

test("unassociated result cannot be attributed to another company, message or receipt", () => {
  assert.equal(inspectRegesResultMetadata(receipt, { ...result, employerId: other }), "scope_mismatch");
  assert.equal(inspectRegesResultMetadata(receipt, { ...result, messageId: other }), "scope_mismatch");
  assert.equal(inspectRegesResultMetadata(receipt, { ...result, responseId: other }), "receipt_unconfirmed");
  assert.equal(inspectRegesResultMetadata({ ...receipt, responseId: nil }, result), "receipt_unconfirmed");
  assert.equal(inspectRegesResultMetadata(receipt, { ...result, responseId: nil }), "receipt_unconfirmed");
});

test("untrusted raw shapes and extra fields cannot be turned into evidence", () => {
  for (const bad of [null, [], "queued", { ...receipt, raw: "data", }, { ...receipt, description: "do not expose" }]) {
    assert.equal(inspectRegesReceiptMetadata(scope, bad), "metadata_unconfirmed");
  }
  const raw = { ...result, description: "unstructured provider details" };
  assert.equal(inspectRegesResultMetadata(receipt, raw), "metadata_unconfirmed");
  assert.equal(inspectRegesResultMetadata(receipt, { ...result, relatedResultsExpected: undefined }), "result_unconfirmed");
  assert.equal(inspectRegesReceiptMetadata(Object.create(scope), receipt), "metadata_unconfirmed");
  assert.equal(inspectRegesReceiptMetadata(scope, {
    ...receipt, get responseId() { throw new Error("should never read"); }
  }), "metadata_unconfirmed");
});
