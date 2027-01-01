import type { NextApiRequest, NextApiResponse } from "next";
import { Telegram, TelegramError } from "telegraf";
import { z } from "zod";
import { env } from "~/env";
import { buildCaption, summaryStatsSchema } from "~/lib/recon/caption";
import { isReconId, outputFilename } from "~/lib/recon/reconId";

const bodySchema = z.object({
  id: z.string().refine(isReconId, "Invalid recon id"),
  chatId: z.number(),
  workbookB64: z.string().min(1),
  summaryStats: summaryStatsSchema,
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: "Invalid body", issues: parsed.error.issues });
  }
  const { id, chatId, workbookB64, summaryStats } = parsed.data;

  const workbook = Buffer.from(workbookB64, 'base64');
  const filename = outputFilename(id);
  const telegram = new Telegram(env.TELEGRAM_BOT_TOKEN);

  try {
    await telegram.sendDocument(
      chatId,
      { source: workbook, filename },
      { caption: buildCaption(id, summaryStats), parse_mode: "HTML" },
    );
    return res.status(200).json({ success: true });
  } catch (err) {
    if (err instanceof TelegramError) {
      return res.status(502).json({ error: err.description });
    }
    return res
      .status(500)
      .json({ error: (err as Error).message ?? "Failed to send document" });
  }
}
