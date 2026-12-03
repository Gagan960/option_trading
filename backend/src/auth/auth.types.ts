export interface SafeUser {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthResponse {
  accessToken: string;
  user: SafeUser;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: SafeUser;
  }
}
