import { INTEREST_FORM_URL, INTEREST_ENTRY, INTEREST_CHOICES } from './config.js';

// The one shared interest form, with the program already ticked.
// A Settings override (interest_form) is used as-is, without pre-fill.
export function interestUrl(programKey, override = '') {
  const own = override.trim();
  if (own) return own;
  return `${INTEREST_FORM_URL}?usp=pp_url&${INTEREST_ENTRY}=${encodeURIComponent(INTEREST_CHOICES[programKey])}`;
}
