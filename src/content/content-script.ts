/**
 * Webpack content-script entry. Loading this module boots exactly one page
 * session; the session itself stays import-safe in `session/content-session`.
 */
import { startContentSession } from './session/content-session';

startContentSession();
