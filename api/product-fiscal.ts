import { z } from "zod";
const rate = z.coerce.number().min(0).max(100).default(0);
const amount = z.coerce.number().min(0).max(99999999).default(0);
const optionalDate = z.iso.date().or(z.literal("")).default("");
export const productFiscal = z
  .object({
    ipi2027Exception: z.enum(["", "ZFM"]).default(""),
    isCst: z
      .string()
      .regex(/^\d{3}$/)
      .or(z.literal(""))
      .default(""),
    isClass: z
      .string()
      .regex(/^\d{6}$/)
      .or(z.literal(""))
      .default(""),
    validFrom: optionalDate,
    validUntil: optionalDate,
    cfopInterstate: z
      .string()
      .regex(/^6\d{3}$/)
      .or(z.literal(""))
      .default(""),
    stMva: z.coerce.number().min(0).max(1000).default(0),
    stReduction: rate,
    stRate: rate,
    stFcpRate: rate,
    stOwnRate: rate,
    retainedBase: amount,
    retainedRate: rate,
    retainedAmount: amount,
    retainedFcpBase: amount,
    retainedFcpRate: rate,
    retainedFcpAmount: amount,
    creditRate: rate,
    ipi: z.enum(["", "50", "51", "52", "53", "54", "55", "99"]).default(""),
    ipiRate: rate,
    ipiCode: z
      .string()
      .regex(/^\d{3}$/)
      .or(z.literal(""))
      .default(""),
    difalUf: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .or(z.literal(""))
      .default(""),
    difalRate: rate,
    difalInterstate: z.coerce
      .number()
      .refine((v) => [0, 4, 7, 12].includes(v))
      .default(0),
    difalFcpRate: rate,
    rtc: z.enum(["", "regular", "outside"]).default(""),
    rtcCst: z
      .string()
      .regex(/^\d{3}$/)
      .or(z.literal(""))
      .default(""),
    rtcClass: z
      .string()
      .regex(/^\d{6}$/)
      .or(z.literal(""))
      .default(""),
    ncm: z.string().regex(/^\d{8}$/),
    cest: z
      .string()
      .regex(/^\d{7}$/)
      .or(z.literal(""))
      .default(""),
    cfop: z.string().regex(/^5\d{3}$/),
    origin: z.enum(["0", "1", "2", "3", "4", "5", "6", "7", "8"]),
    icms: z.enum([
      "102",
      "103",
      "300",
      "400",
      "40",
      "41",
      "50",
      "00",
      "10",
      "30",
      "60",
      "201",
      "202",
      "203",
      "500",
    ]),
    icmsRate: z.coerce.number().min(0).max(100).default(0),
    pis: z.enum(["01", "04", "06", "07", "08", "09"]),
    pisRate: z.coerce.number().min(0).max(100).default(0),
    cofins: z.enum(["01", "04", "06", "07", "08", "09"]),
    cofinsRate: z.coerce.number().min(0).max(100).default(0),
  })
  .superRefine((v, ctx) => {
    for (const [code, rate] of [
      [["00", "10"].includes(v.icms) ? "01" : "", v.icmsRate],
      [v.pis, v.pisRate],
      [v.cofins, v.cofinsRate],
    ] as const) {
      if (code !== "01" && rate !== 0)
        ctx.addIssue({
          code: "custom",
          message: "Alíquota preenchida para tributação sem destaque.",
        });
    }
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    if (
      (v.isCst || v.isClass) &&
      (!v.isCst || !v.isClass || v.rtc !== "regular")
    )
      issue("Imposto Seletivo exige CST, classificação e apuração regular.");
    if (v.validFrom && v.validUntil && v.validUntil < v.validFrom)
      issue("Confira a vigência fiscal.");
    if (
      ["10", "30", "201", "202", "203"].includes(v.icms) &&
      (!v.cest || !v.stRate)
    )
      issue("ST exige CEST e alíquota.");
    if (["60", "500"].includes(v.icms) && !v.cest)
      issue("Mercadoria com ST retida exige CEST.");
    if (v.ipi && !v.ipiCode) issue("Preencha o enquadramento legal do IPI.");
    if (v.rtc === "regular" && (!v.rtcCst || !v.rtcClass))
      issue("Preencha CST e cClassTrib de IBS/CBS.");
    if (v.rtcClass && v.rtcCst && v.rtcClass.slice(0, 3) !== v.rtcCst)
      issue("cClassTrib incompatível com o CST.");
  });
