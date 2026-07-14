// D7: pure invite-text builder for admin-direct student registration. Turns
// the one-time login URL + email + temp password into a single paste-ready
// string the admin can drop into LINE/email/chat. Pure formatting only — no
// I/O, no clipboard, no persistence.

export function buildInviteText(input: {
  loginUrl: string;
  email: string;
  tempPassword: string;
}): string {
  const loginUrl = input.loginUrl.trim();
  const email = input.email.trim();
  const tempPassword = input.tempPassword.trim();

  return `Sign in at ${loginUrl} with your email (${email}) and this temporary password: ${tempPassword} — you'll be asked to set a new password the first time you log in.`;
}
