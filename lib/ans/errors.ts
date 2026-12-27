export type AnsErrorCode =
  | "MALFORMED_COSE"
  | "UNKNOWN_TL_KEY"
  | "BAD_TL_SIGNATURE"
  | "BAD_INCLUSION_PROOF"
  | "NOT_IN_DIRECTORY"
  | "NAME_MISMATCH"
  | "AGENT_NOT_ACTIVE"
  | "STATUS_EXPIRED"
  | "IDENTITY_NOT_LINKED"
  | "UNSUPPORTED_IDENTITY"
  | "TL_UNAVAILABLE";

export class AnsError extends Error {
  readonly code: AnsErrorCode;

  constructor(code: AnsErrorCode, message: string) {
    super(`${code}: ${message}`);
    this.name = "AnsError";
    this.code = code;
  }
}

/** By name, not by class: the directory is shared between routes, and each route may carry its own copy of this module. */
export function isAnsError(error: unknown): error is AnsError {
  return error instanceof Error && error.name === "AnsError" && "code" in error;
}

/** The log gave no answer (it is off, or failing), as opposed to answering that it does not know the agent. */
export function logDidNotAnswer(error: unknown): boolean {
  return isAnsError(error) && error.code === "TL_UNAVAILABLE" && !/: HTTP 4\d\d$/.test(error.message);
}
