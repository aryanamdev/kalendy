export function inviteTemplate(params: {
  organizationName: string;
  inviterName: string;
  acceptUrl: string;
}) {
  const subject = `${params.inviterName} invited you to join ${params.organizationName} on Appointment OS`;
  const text = `${params.inviterName} invited you to join ${params.organizationName} on Appointment OS.\n\nAccept the invite:\n${params.acceptUrl}\n\nThis link expires in 7 days.`;
  const html = `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <p><strong>${params.inviterName}</strong> invited you to join <strong>${params.organizationName}</strong> on Appointment OS.</p>
      <p><a href="${params.acceptUrl}" style="display: inline-block; padding: 10px 20px; background: #0f6b4f; color: #fff; text-decoration: none; border-radius: 6px;">Accept invite</a></p>
      <p style="color: #666; font-size: 13px;">This link expires in 7 days. If you weren't expecting this, you can ignore this email.</p>
    </div>
  `;
  return { subject, html, text };
}
