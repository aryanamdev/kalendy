function wrap(name: string, message: string, detail: string) {
  return `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <p>Hi ${name},</p>
      <p>${message}</p>
      <p style="color: #666; font-size: 13px;">${detail}</p>
    </div>
  `;
}

export function passwordChangedTemplate(params: { name: string }) {
  return {
    subject: "Your password was changed — Appointment OS",
    text: `Hi ${params.name},\n\nYour Appointment OS password was just changed. If this wasn't you, contact support immediately — every other session has been signed out.`,
    html: wrap(
      params.name,
      "Your password was just changed.",
      "If this wasn't you, contact support immediately — every other session has been signed out as a precaution.",
    ),
  };
}

export function accountLockedTemplate(params: { name: string; lockedForMinutes: number }) {
  return {
    subject: "Multiple failed sign-in attempts — Appointment OS",
    text: `Hi ${params.name},\n\nWe locked your account for ${params.lockedForMinutes} minute(s) after several failed sign-in attempts. If this wasn't you, consider resetting your password.`,
    html: wrap(
      params.name,
      `We locked your account for ${params.lockedForMinutes} minute(s) after several failed sign-in attempts.`,
      "If this wasn't you, consider resetting your password once the lock clears.",
    ),
  };
}

export function newLoginLocationTemplate(params: { name: string; ipAddress: string }) {
  return {
    subject: "New sign-in to your account — Appointment OS",
    text: `Hi ${params.name},\n\nYour account was just signed in to from a new location (IP ${params.ipAddress}). If this was you, no action is needed.`,
    html: wrap(
      params.name,
      `Your account was just signed in to from a new location (IP ${params.ipAddress}).`,
      "If this was you, no action is needed. If not, change your password immediately.",
    ),
  };
}
