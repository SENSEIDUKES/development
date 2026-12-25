/**
 * jsdom replaces `Uint8Array` but not `TextEncoder`, so a test can hold two kinds of byte array that
 * no browser has, and SPP builds a damaged archive from the mix. Import this in jsdom tests that make packages.
 */
globalThis.Uint8Array = new TextEncoder().encode('').constructor as Uint8ArrayConstructor;
