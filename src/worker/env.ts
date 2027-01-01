import type { Box } from "./box.ts";
import type { Directory } from "./directory.ts";

export interface Env {
  ASSETS: Fetcher;
  BOXES: DurableObjectNamespace<Box>;
  DIRECTORY: DurableObjectNamespace<Directory>;
  LOGINS: RateLimit;
  TEMP: RateLimit;
  /** The key that opens the panel. Nothing opens until it exists. */
  HOOKBOX_KEY?: string;
  /** "1" on hookbox.nicodelatam.com: serves the site and lends temporary boxes. */
  PUBLIC_SITE?: string;
}
