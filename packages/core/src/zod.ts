/**
 * The one way core imports zod. Zod's fast path compiles validators with `new Function`; our
 * Content Security Policy forbids eval, and the attempt alone is reported as a violation (found by
 * Lighthouse, Day 10; again on Day 37 in Firefox when a schema was built before the setting ran).
 * Setting it here, in the module every schema imports, makes it run before any schema exists.
 */
import { z } from "zod";

z.config({ jitless: true });

export { z };
