export function resetPasswordTemplate(params: { name: string; resetUrl: string }) {
  const subject = "Reset your password — Appointment OS";
  const text = `Hi ${params.name},\n\nSomeone requested a password reset for your account. If this was you, set a new password here:\n${params.resetUrl}\n\nThis link expires in 1 hour and can only be used once. If you didn't request this, you can ignore this email — your password won't change.`;
  const html = `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <p>Hi ${params.name},</p>
      <p>Someone requested a password reset for your account. If this was you, set a new password below.</p>
      <p><a href="${params.resetUrl}" style="display: inline-block; padding: 10px 20px; background: #0f6b4f; color: #fff; text-decoration: none; border-radius: 6px;">Reset password</a></p>
      <p style="color: #666; font-size: 13px;">This link expires in 1 hour and can only be used once. If you didn't request this, you can ignore this email — your password won't change.</p>
    </div>
  `;
  return { subject, html, text };
}
