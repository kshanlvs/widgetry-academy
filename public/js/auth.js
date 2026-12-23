/* ===== Authentication Utilities ===== */

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  updateProfile,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import { auth } from "./firebase-init.js";
import { JOBS_API } from "../jobs-api-url.js";

// Every page uses Firebase's own default storage for the session (kept until logout). Don't call setPersistence here:
// pages using different storage move the session back and forth, and other open tabs then see the person as logged out.

/** The page to open after login. Only pages of this site are allowed. */
export function safeNext(raw, fallback = "/pages/dashboard.html") {
  try {
    const u = new URL(raw || fallback, location.origin);
    if (u.origin !== location.origin || !String(raw || "/").startsWith("/") || /\/pages\/(login|register)\.html$/.test(u.pathname)) return fallback;
    return u.pathname + u.search + u.hash;
  } catch { return fallback; }
}
export const loginUrl = (next = location.pathname + location.search + location.hash) => "/pages/login.html?next=" + encodeURIComponent(next);

/**
 * For pages that need a signed-in person. Resolves with the user, or sends them to log in and back again.
 * If they log out (here or in another tab), or come back with the Back button after logging out, the page closes.
 */
export function requireUser({ after = "/?home=1" } = {}) {
  return new Promise(resolve => {
    let user = null;
    onAuthStateChanged(auth, u => {
      if (u) { if (user && user.uid !== u.uid) return location.reload(); if (!user) { user = u; resolve(u); } return; }
      location.replace(user ? after : loginUrl());
    });
    window.addEventListener("pageshow", e => { if (e.persisted && !auth.currentUser) location.replace(after); });
  });
}

/** Logs out and leaves the page, so Back can't reopen it. */
export async function logout(to = "/?home=1") {
  await signOut(auth);
  location.replace(to);
}

/**
 * Calls our API as the signed-in person. The login token lasts an hour, so it is asked for on every call (Firebase
 * renews it when needed), and once more if the server says it has expired.
 */
export async function api(path, { method = "GET", body, raw = false } = {}) {
  const send = async fresh => {
    const headers = body === undefined ? {} : { "content-type": "application/json" };
    if (auth.currentUser) headers.authorization = "Bearer " + await auth.currentUser.getIdToken(fresh);
    return fetch(JOBS_API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  };
  let r;
  try { r = await send(false); if (r.status === 401 && auth.currentUser) r = await send(true); }
  catch (e) { throw Object.assign(new Error("You seem to be offline. Check your connection and try again."), { code: e?.code }); }
  if (raw && r.ok) return r;
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((d.error || "That didn't work. Please try again.").replace(/^[a-zA-Z]+: /, "")), { status: r.status });
  return d;
}

/**
 * Register new user
 * @param {string} email - User email
 * @param {string} password - User password
 * @param {object} userData - Additional user data (name, phone, etc.)
 * @returns {Promise<object>} User object with UID
 */
export async function registerUser(email, password, userData) {
  try {
    const userCred = await createUserWithEmailAndPassword(auth, email, password);
    const user = userCred.user;

    // Update profile with display name
    if (userData.name) {
      await updateProfile(user, { displayName: userData.name });
    }

    return {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      ...userData,
    };
  } catch (error) {
    throw new Error(`Registration failed: ${error.message}`);
  }
}

/**
 * Sign in user
 * @param {string} email - User email
 * @param {string} password - User password
 * @returns {Promise<object>} User object
 */
export async function loginUser(email, password) {
  try {
    const userCred = await signInWithEmailAndPassword(auth, email, password);
    return {
      uid: userCred.user.uid,
      email: userCred.user.email,
      displayName: userCred.user.displayName,
    };
  } catch (error) {
    throw new Error(`Login failed: ${error.message}`);
  }
}

/**
 * Sign out current user
 * @returns {Promise<void>}
 */
export async function logoutUser() {
  try {
    await signOut(auth);
  } catch (error) {
    throw new Error(`Logout failed: ${error.message}`);
  }
}

/**
 * Send password reset email
 * @param {string} email - User email
 * @returns {Promise<void>}
 */
export async function resetPassword(email) {
  try {
    await sendPasswordResetEmail(auth, email);
  } catch (error) {
    throw new Error(`Password reset failed: ${error.message}`);
  }
}

/**
 * Get current user
 * @returns {object|null} Current user or null
 */
export function getCurrentUser() {
  return auth.currentUser;
}

/**
 * Wait for auth to load
 * @returns {Promise<object|null>} Current user or null
 */
export function onAuthReady() {
  return new Promise((resolve) => {
    const stop = onAuthStateChanged(auth, (user) => {
      resolve(user);
      setTimeout(() => stop(), 0);
    });
  });
}

/**
 * Listen to auth state changes
 * @param {function} callback - Function to call when auth state changes
 * @returns {function} Unsubscribe function
 */
export function watchAuthState(callback) {
  return onAuthStateChanged(auth, callback);
}

/**
 * Check if user is authenticated
 * @returns {boolean}
 */
export function isAuthenticated() {
  return auth.currentUser !== null;
}

/**
 * Get auth token
 * @returns {Promise<string>} ID token
 */
export async function getAuthToken() {
  if (!auth.currentUser) return null;
  return await auth.currentUser.getIdToken();
}
