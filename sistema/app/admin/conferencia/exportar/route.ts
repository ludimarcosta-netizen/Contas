import { account } from "../../../../lib/auth";
import {
  buildConferenceIndex,
  CONFERENCE_ALERTS,
  type ConferenceAlertCode,
} from "../../../../lib/conference";
import { buildConferenceCsv, buildConferencePdf } from "../../../../lib/conference-export";

export async function GET(request: Request) {
  const user = await account();
  if (user?.role !== "admin") return new Response(null, { status: 403 });

  const params = new URL(request.url).searchParams;
  const entityRaw = Number(params.get("entidade") ?? "");
  const yearRaw = Number(params.get("exercicio") ?? "");
  const term = (params.get("termo") ?? "").trim().slice(0, 160);
  const search = (params.get("busca") ?? "").trim().slice(0, 160);
  const onlyAlerts = params.get("avisos") === "1";
  const typeRaw = (params.get("tipo") ?? "").trim();
  const alertCode = Object.hasOwn(CONFERENCE_ALERTS, typeRaw) ? (typeRaw as ConferenceAlertCode) : "";
  const includeWithdrawn = params.get("retiradas") !== "0";
  const format = params.get("formato") === "csv" ? "csv" : "pdf";

  const report = await buildConferenceIndex({
    entityId: Number.isSafeInteger(entityRaw) && entityRaw > 0 ? entityRaw : null,
    year: Number.isSafeInteger(yearRaw) && yearRaw >= 1900 && yearRaw <= 2100 ? yearRaw : null,
    term,
    search,
    onlyAlerts,
    alertCode,
    includeWithdrawn,
  });

  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };

  if (format === "csv") {
    const csv = buildConferenceCsv(report);
    return new Response(csv, {
      headers: {
        ...headers,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="indice-conferencia.csv"',
      },
    });
  }

  const pdfBytes = await buildConferencePdf(report);
  return new Response(Buffer.from(pdfBytes), {
    headers: {
      ...headers,
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="indice-conferencia.pdf"',
    },
  });
}
