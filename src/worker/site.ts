import type { Env } from "./env.ts";

const PACKAGE = "https://registry.npmjs.org/@nicodelatam%2fhookbox/latest";

/** hookbox.nicodelatam.com only. Its pages show the npm command; if npm does not have the package, the copy this site serves. */
export async function servePublicPage(request: Request, env: Env, context: ExecutionContext): Promise<Response> {
  const page = await env.ASSETS.fetch(request);
  if (!page.headers.get("content-type")?.startsWith("text/html") || (await onNpm(context))) return page;
  const html = (await page.text()).replaceAll("npx @nicodelatam/hookbox", `npx https://${new URL(request.url).host}/cli.tgz`);
  const headers = new Headers(page.headers);
  headers.delete("etag");
  headers.delete("content-length");
  return new Response(html, { status: page.status, headers });
}

async function onNpm(context: ExecutionContext): Promise<boolean> {
  const saved = await caches.default.match(PACKAGE);
  if (saved) return (await saved.text()) === "yes";
  const found = await fetch(PACKAGE, { method: "HEAD", signal: AbortSignal.timeout(2000) }).then(
    (response) => response.ok,
    () => false,
  );
  context.waitUntil(caches.default.put(PACKAGE, new Response(found ? "yes" : "no", { headers: { "cache-control": "max-age=600" } })));
  return found;
}
