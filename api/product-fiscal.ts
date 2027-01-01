import { z } from "zod";
export const productFiscal = z
  .object({
    ncm: z.string().regex(/^\d{8}$/),
    cest: z
      .string()
      .regex(/^\d{7}$/)
      .or(z.literal(""))
      .default(""),
    cfop: z.string().regex(/^5\d{3}$/),
    origin: z.enum(["0", "1", "2", "3", "4", "5", "6", "7", "8"]),
    icms: z.enum(["102", "103", "300", "400", "40", "41", "50", "00"]),
    icmsRate: z.coerce.number().min(0).max(100).default(0),
    pis: z.enum(["01", "04", "06", "07", "08", "09"]),
    pisRate: z.coerce.number().min(0).max(100).default(0),
    cofins: z.enum(["01", "04", "06", "07", "08", "09"]),
    cofinsRate: z.coerce.number().min(0).max(100).default(0),
  })
  .superRefine((v, ctx) => {
    for (const [code, rate] of [
      [v.icms === "00" ? "01" : "", v.icmsRate],
      [v.pis, v.pisRate],
      [v.cofins, v.cofinsRate],
    ] as const) {
      if (code !== "01" && rate !== 0)
        ctx.addIssue({
          code: "custom",
          message: "Alíquota preenchida para tributação sem destaque.",
        });
    }
  });
