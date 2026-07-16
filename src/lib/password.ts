import zxcvbn from "zxcvbn";

/** Shared by the register form's live strength meter and the server-side check it must match. */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MIN_SCORE = 2;

export interface PasswordStrength {
  score: number;
  isAcceptable: boolean;
  warning: string | undefined;
  suggestions: readonly string[];
}

export function checkPasswordStrength(
  password: string,
  userInputs: string[] = [],
): PasswordStrength {
  const result = zxcvbn(password, userInputs);
  return {
    score: result.score,
    isAcceptable: password.length >= PASSWORD_MIN_LENGTH && result.score >= PASSWORD_MIN_SCORE,
    warning: result.feedback.warning || undefined,
    suggestions: result.feedback.suggestions,
  };
}
