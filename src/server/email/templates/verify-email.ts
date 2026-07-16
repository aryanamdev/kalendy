export function verifyEmailTemplate(params: { name: string; verifyUrl: string }) {
  const subject = "Verify your email — Appointment OS";
  const text = `Hi ${params.name},\n\nVerify your email to finish setting up your Appointment OS account:\n${params.verifyUrl}\n\nThis link expires in 24 hours. If you didn't create an account, you can ignore this email.`;
  const html = `
    <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
      <p>Hi ${params.name},</p>
      <p>Verify your email to finish setting up your Appointment OS account.</p>
      <p><a href="${params.verifyUrl}" style="display: inline-block; padding: 10px 20px; background: #0f6b4f; color: #fff; text-decoration: none; border-radius: 6px;">Verify email</a></p>
      <p style="color: #666; font-size: 13px;">This link expires in 24 hours. If you didn't create an account, you can ignore this email.</p>
    </div>
  `;
  return { subject, html, text };
}
