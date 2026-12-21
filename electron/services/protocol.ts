import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { app, protocol } from "electron";
import { parseByteRange } from "./byte-range";

export const CASTRUM_MEDIA_SCHEME = "castrum-media";

let previewDir: string | null = null;
export function setPreviewDir(dir: string){ previewDir=dir; }

let activeProjectSamplesDir: string | null = null;

export function setActiveProjectSamplesDir(dir: string | null): void {
  activeProjectSamplesDir = dir ? path.resolve(dir) : null;
}

export function getBuiltinSamplesDir(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "samples");
  }
  return path.resolve(app.getAppPath(), "resources", "samples");
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".wav":
      return "audio/wav";
    case ".ogg":
      return "audio/ogg";
    case ".mp3":
      return "audio/mpeg";
    case ".flac":
      return "audio/flac";
    case ".json":
      return "application/json; charset=utf-8";
    default:
      return "application/octet-stream";
  }
}

function safeResolveSubpath(rootDir: string, relativeParts: string[]): string | null {
  const decoded = relativeParts.map((part) => decodeURIComponent(part));
  const target = path.resolve(rootDir, ...decoded);
  const normalizedRoot = path.resolve(rootDir);
  if (target !== normalizedRoot && !target.startsWith(`${normalizedRoot}${path.sep}`)) {
    return null;
  }
  return target;
}

export function registerMediaSchemePrivileges(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: CASTRUM_MEDIA_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
      },
    },
  ]);
}

export function registerMediaProtocolHandler(): void {
  protocol.handle(CASTRUM_MEDIA_SCHEME, async (request) => {
    const corsHeaders: Record<string, string> = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      "Access-Control-Allow-Headers": "Range, Content-Type",
      "Accept-Ranges": "bytes",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const scope = url.hostname; // "builtin" | "project"
    const pathParts = url.pathname.split("/").filter(Boolean);

    let rootDir: string | null = null;
    if (scope === "builtin") {
      rootDir = getBuiltinSamplesDir();
    } else if (scope === "preview") {
      rootDir = previewDir;
    } else if (scope === "project") {
      rootDir = activeProjectSamplesDir;
    }

    if (!rootDir || pathParts.length === 0) {
      return new Response("Not found", { status: 404, headers: corsHeaders });
    }

    const filePath = safeResolveSubpath(rootDir, pathParts);
    if (!filePath || !fs.existsSync(filePath)) {
      return new Response("Not found", { status: 404, headers: corsHeaders });
    }

    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) {
      return new Response("Not found", { status: 404, headers: corsHeaders });
    }

    const mime = getMimeType(filePath);
    const rangeHeader = request.headers.get("range");

    if (rangeHeader) {
      const range = parseByteRange(rangeHeader, stat.size);
      if (range) {
        const { start, end } = range;
        const chunkSize = end - start + 1;
        const nodeStream = fs.createReadStream(filePath, { start, end });
        const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
        return new Response(webStream, {
          status: 206,
          headers: {
            ...corsHeaders,
            "Content-Type": mime,
            "Content-Length": String(chunkSize),
            "Content-Range": `bytes ${start}-${end}/${stat.size}`,
          },
        });
      }
      return new Response("Range Not Satisfiable", {
        status: 416,
        headers: {
          ...corsHeaders,
          "Content-Range": `bytes */${stat.size}`,
        },
      });
    }

    const nodeStream = fs.createReadStream(filePath);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
    return new Response(webStream, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": mime,
        "Content-Length": String(stat.size),
      },
    });
  });
}
