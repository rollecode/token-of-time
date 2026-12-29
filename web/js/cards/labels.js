import { NBSP } from '../format.js';

/** "73 %", rounded. */
export const pct = (n) => `${Math.round(n)}${NBSP}%`;

/** Hover text with one labelled value. */
export const tipOf = (head, label, value, color) => ({ head, rows: [{ label, value, color }] });
