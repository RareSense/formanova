/**
 * An id for a mark, change or picture. Not crypto.randomUUID: that exists only
 * on https and localhost, and testing on a phone uses a plain network address.
 */
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
