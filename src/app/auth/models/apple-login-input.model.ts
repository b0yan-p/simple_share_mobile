export interface AppleLoginInput {
  idToken: string;
  authorizationCode: string;
  nonce: string;
  firstName?: string;
  lastName?: string;
}
