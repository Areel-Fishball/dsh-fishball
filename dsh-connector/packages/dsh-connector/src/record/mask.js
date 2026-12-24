/**
 * Masks secrets in a session record's texts before they leave this device.
 *
 * `redact` (dsh-connector-shared) hides values assigned to a credential name, bearer credentials and
 * long opaque runs. It keeps '/' and '.' out of a run so paths stay readable, which leaves the
 * shapes below; they follow the formats DSH's own secret mask knows (dsh-client-ui-secret-mask
 * credential-formats.ts). A miss shows a key on the owner's page, a false hit hides an ordinary
 * word, so these lean to hiding.
 */
import { redact } from 'dsh-connector-shared/redact'

const MASK = '[redacted]'
const FORMATS = Object.freeze([
  // A private key block, or what is left of one that was cut before its end line.
  [/-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----|$)/g, MASK],
  // A line of a key body alone (a file read from the middle): base64 with upper case, lower case and a digit.
  [/^(?=[^\n]*[A-Z])(?=[^\n]*[a-z])(?=[^\n]*\d)[A-Za-z0-9+/]{40,}={0,2}$/gm, MASK],
  // The password of an address (`scheme://user:password@host`).
  [/(:\/\/[^\s/:@?#"']*:)[^\s/@?#"']+(?=@)/g, '$1' + MASK],
  // Provider keys by their fixed start; the long ones are opaque runs already.
  [/\b(?:sk-|AIza|gh[pousr]_|github_pat_|glpat-|npm_|hf_|xox[abprs]-|[sr]k_(?:live|test)_|whsec_)[\w-]{10,}/g, MASK],
  [/\b(?:(?:AKIA|ASIA)[A-Z0-9]{16}|LTAI[A-Za-z0-9]{12,20}|AKID[A-Za-z0-9]{28,36})\b/g, MASK],
  [/\beyJ[\w-]{8,}\.eyJ[\w-]+\.[\w-]+/g, MASK],
])

/** `text` with every secret shape above replaced. Masking a masked text again changes nothing. */
export const maskSecrets = (text) => redact(FORMATS.reduce((masked, [shape, mask]) => masked.replace(shape, mask), text))
