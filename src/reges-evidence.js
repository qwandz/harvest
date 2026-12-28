/**
 * REGES-ONLINE groundwork, not a connector.
 * These helpers accept ONLY normalized, already-authorized metadata, never a raw
 * provider body, token, file or identity record. No HTTP, storage or submission.
 * See docs/REGES_INTEGRATION_FOUNDATION.md for the precise source and limitations.
 */
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NIL_GUID = "00000000-0000-0000-0000-000000000000";

function normalizedGuid(value) {
  if (typeof value !== "string") return null;
  // Both forms occur in the public XSD GUID type. Do not coerce values.
  const s = value.startsWith("{") && value.endsWith("}") ? value.slice(1, -1) : value;
  return GUID.test(s) && s.length === 36 ? s.toLowerCase() : null;
}
function id(value) {
  const s = normalizedGuid(value);
  return s && s !== NIL_GUID ? s : null;
}
function exactRecord(record, keys) {
  if (record === null || typeof record !== "object" || Array.isArray(record)) return false;
  // Only plain JSON records of explicitly extracted metadata can enter.
  const proto = Object.getPrototypeOf(record);
  if (proto !== Object.prototype && proto !== null) return false;
  const fields = Reflect.ownKeys(record);
  return fields.length === keys.length && keys.every(key => {
    const descriptor = Object.getOwnPropertyDescriptor(record, key);
    return descriptor && Object.hasOwn(descriptor, "value");
  });
}
const scopeKeys = ["employerId", "messageId"];
const receiptKeys = [...scopeKeys, "responseId"];
const resultKeys = [...receiptKeys, "code", "codeType", "relatedResultsExpected"];

function matchScope(expected, observed) {
  const expectedEmployer = id(expected.employerId);
  const expectedMessage = id(expected.messageId);
  const employer = id(observed.employerId);
  const message = id(observed.messageId);
  if (!expectedEmployer || !expectedMessage || !employer || !message) return "scope_unconfirmed";
  if (employer !== expectedEmployer || message !== expectedMessage) return "scope_mismatch";
  return null;
}

// An employer-reference equality check is NOT validation of a real token,
// employer CUI, mandate or connection. The production body contract is unknown.
export function compareRegesEmployerReference(expectedEmployerId, observedEmployerId) {
  const a = id(expectedEmployerId);
  const b = id(observedEmployerId);
  return !a || !b ? "reference_unconfirmed" : a === b ? "reference_matches" : "reference_mismatch";
}

// A synchronous MessageResponse merely queues a request (or is a documented
// nil-response-id rejection). It must never be shown as successful registration.
export function inspectRegesReceiptMetadata(expectedScope, receipt) {
  if (!exactRecord(expectedScope, scopeKeys) || !exactRecord(receipt, receiptKeys)) {
    return "metadata_unconfirmed";
  }
  const problem = matchScope(expectedScope, receipt);
  if (problem) return problem;
  const received = normalizedGuid(receipt.responseId);
  if (!received) return "receipt_unconfirmed";
  return received === NIL_GUID ? "schema_rejection_reported" : "queued_only";
}

// Inspect a *single* already-associated asynchronous result. This conservative
// local guard requires matching receipt IDs as well as employer/message IDs.
// An alternative provider correlation rule needs independent validation.
// "reported_*" is not official transmission/filing proof or a whole-history
// conclusion, and no action or retry is triggered. The boolean must be explicit.
export function inspectRegesResultMetadata(expectedReceipt, result) {
  if (!exactRecord(expectedReceipt, receiptKeys) || !exactRecord(result, resultKeys)) {
    return "metadata_unconfirmed";
  }
  const problem = matchScope(expectedReceipt, result);
  if (problem) return problem;
  const expectedResponse = id(expectedReceipt.responseId);
  const observedResponse = id(result.responseId);
  if (!expectedResponse || !observedResponse || expectedResponse !== observedResponse) {
    return "receipt_unconfirmed";
  }
  if (typeof result.relatedResultsExpected !== "boolean") return "result_unconfirmed";
  const outcome = result.code === "FAIL" && result.codeType === "ERROR" ? "failure"
    : result.code === "SUCCES" && result.codeType === "WARNING" ? "warning"
    : result.code === "SUCCES" && result.codeType === "SUCCES" ? "success"
    : null;
  if (!outcome) return "result_unconfirmed";
  // A provider-reported success with more results expected is intermediate.
  return result.relatedResultsExpected ? `intermediate_${outcome}` : `reported_${outcome}`;
}
