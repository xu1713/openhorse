/**
 * Authentication utilities for OpenHorse
 * Manages login state, tokens, and role-based access control
 */

export type UserRole = "user" | "admin";

export interface AuthUser {
  username: string;
  role: UserRole;
}

const TOKEN_KEY = "openhorse.auth.token";
const USER_KEY = "openhorse.auth.user";

/**
 * Get the current authentication token
 */
export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

/**
 * Get the current authenticated user
 */
export function getAuthUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  const userJson = localStorage.getItem(USER_KEY);
  if (!userJson) return null;
  try {
    return JSON.parse(userJson) as AuthUser;
  } catch {
    return null;
  }
}

/**
 * Save authentication session (token + user)
 */
export function saveAuthSession(token: string, user: AuthUser): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

/**
 * Clear authentication session
 */
export function clearAuthSession(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

/**
 * Check if user is authenticated
 */
export function isAuthenticated(): boolean {
  return getAuthToken() !== null && getAuthUser() !== null;
}

/**
 * Check if current user is admin
 */
export function isAdmin(): boolean {
  const user = getAuthUser();
  return user?.role === "admin";
}

/**
 * Check if current user is regular user
 */
export function isUser(): boolean {
  const user = getAuthUser();
  return user?.role === "user";
}
