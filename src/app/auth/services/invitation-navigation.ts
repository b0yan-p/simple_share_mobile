/** Only an authenticated tab screen can be an invitation return destination. */
export function invitationReturnUrl(url: string | undefined): string | undefined {
  return url && /^\/(home|groups|activities|connections|settings)(?:[/?#]|$)/.test(url)
    ? url
    : undefined;
}

export interface InvitationNavigationInfo {
  invitationReturnTo?: string;
}
