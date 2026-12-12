import { z } from "zod";
import { money } from "../app/format";

export const letterContentSchema = z.object({
  title: z.string().trim().max(160),
  date: z.string().trim().max(160),
  recipient: z.string().trim().max(300),
  subject: z.string().trim().max(300),
  introduction: z.string().trim().min(1).max(2400),
  details: z.string().trim().max(1600),
  total: z.string().trim().max(220),
  closing: z.string().trim().max(160),
  representative: z.string().trim().max(180),
  position: z.string().trim().max(120),
});

export type LetterContent = z.infer<typeof letterContentSchema>;

export function letterContent(data: {
  date: string; period: string; object: string; agreement: string; authorization: string | null;
  transfer: number | null; accumulated?: number; total: number; introduction: string;
  representative: string; position?: string | null;
}): LetterContent {
  return {
    title: "Ofício de encaminhamento",
    date: `Chapadão do Céu, ${data.date}.`,
    recipient: "À Prefeitura Municipal de Chapadão do Céu",
    subject: "Assunto: Prestação de contas de convênio",
    introduction: data.introduction,
    details: [
      "Período da prestação: " + data.period,
      "Objeto do convênio: " + data.object,
      data.agreement && "Termo de convênio: " + data.agreement,
      data.authorization && "Ato autorizativo: " + data.authorization,
      data.transfer !== null && "Valor repassado no exercício: " + money(data.transfer),
      data.accumulated !== undefined && "Despesas acumuladas no exercício até o fim do período: " + money(data.accumulated),
    ].filter(Boolean).join("\n"),
    total: "Total das despesas desta prestação: " + money(data.total),
    closing: "Atenciosamente,",
    representative: data.representative,
    position: data.position || "Responsável pela entidade",
  };
}
