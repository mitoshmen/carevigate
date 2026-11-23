/** UI discoverability only. Never substitutes for owner-session authorization. */
export function ownerPanelVisible(identities: readonly {provider: string; email?: string | null; emailVerified?: boolean | null}[], ownerEmail = process.env.OWNER_EMAIL): boolean {
  const expected = ownerEmail?.trim().toLowerCase();
  if (!expected) return false;
  return identities.some(identity => identity.provider === 'google' && identity.emailVerified === true && identity.email?.trim().toLowerCase() === expected);
}
