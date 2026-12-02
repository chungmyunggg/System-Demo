export const MIN_PASSWORD = 8;
export const MAX_PASSWORD_BYTES = 72; // bcrypt's limit is in bytes, so "é" counts as 2

// The first thing wrong with a new password and its confirmation, or "" when both are fine.
export function passwordProblem(password, confirm) {
  if (password.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters.`;
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) return "That password is too long. Use a shorter one.";
  if (password !== confirm) return "The two passwords don't match.";
  return "";
}
