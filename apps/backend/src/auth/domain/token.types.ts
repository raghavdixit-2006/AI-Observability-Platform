export interface AccessTokenPayload {
  sub: string; // userId
  email: string;
  jti: string;
  kid: string;
  tv: number; // token_version
  iat?: number;
  exp?: number;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}
