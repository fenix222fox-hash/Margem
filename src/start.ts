import { createMiddleware, createStart } from "@tanstack/react-start";
import installPageTemplate from "../scripts/install-page.html?raw";
import { grokOgIdentity } from "virtual:grok-og-identity";
import {
  acceptsHtml,
  injectGrokPwaHead,
  isDocumentPath,
  isInstallQuery,
  renderInstallPageHtml,
  renderWebManifest,
} from "../scripts/grok-pwa-shared.mjs";

function requestHost(request: Request): string {
  return request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
}

async function injectHead(response: Response, host: string): Promise<Response> {
  if (!response.body) return response;
  const html = await response.text();
  const transformed = injectGrokPwaHead(html, {
    host,
    site: grokOgIdentity.site,
  });
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(transformed, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

const grokPwaMiddleware = createMiddleware().server(async ({ next, request }) => {
  if (request.method.toUpperCase() !== "GET") return next();

  const url = new URL(request.url);
  const path = url.pathname;
  const urlWithQuery = path + url.search;
  const host = requestHost(request);

  if (path === "/__grok/manifest.webmanifest" || path === "/__grok/manifest.json") {
    return new Response(renderWebManifest(host), {
      headers: {
        "content-type": "application/manifest+json; charset=utf-8",
        "cache-control": "no-cache",
      },
    });
  }

  if (isInstallQuery(urlWithQuery) && isDocumentPath(path) && acceptsHtml(request.headers.get("accept"))) {
    return new Response(renderInstallPageHtml(installPageTemplate, { host, url: urlWithQuery }), {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-cache",
      },
    });
  }

  if (!isDocumentPath(path)) return next();
  const result = await next();
  if (result instanceof Response) return result;
  const response = result.response;
  if (
    response.body &&
    String(response.headers.get("content-type") ?? "").includes("text/html") &&
    !response.headers.get("content-encoding")
  ) {
    return { ...result, response: await injectHead(response, host) };
  }
  return result;
});

export const startInstance = createStart(() => ({
  requestMiddleware: [grokPwaMiddleware],
}));
