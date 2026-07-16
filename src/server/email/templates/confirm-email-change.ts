export function confirmEmailChangeTemplate(params: {
  name: string;
  confirmUrl: string;
  newEmail: string;
}) {
  const subject = "Confirm your new email — Appointment OS";
  const text = `Hi ${params.name},\n\nConfirm that ${params.newEmail} should become your Appointment OS login email:\n${params.confirmUrl}\n\nThis link expires in 24 hours. If you didn't request this change, you can ignore this email — your login email won't change.`;
  const html = `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <p>Hi ${params.name},</p>
      <p>Confirm that <strong>${params.newEmail}</strong> should become your Appointment OS login email.</p>
      <p><a href="${params.confirmUrl}" style="display: inline-block; padding: 10px 20px; background: #0f6b4f; color: #fff; text-decoration: none; border-radius: 6px;">Confirm email change</a></p>
      <p style="color: #666; font-size: 13px;">This link expires in 24 hours. If you didn't request this change, you can ignore this email — your login email won't change.</p>
    </div>
  `;
  return { subject, html, text };
}
