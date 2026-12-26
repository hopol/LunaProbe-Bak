import { z } from "zod";
import { formatSender } from "../../../shared/mailSender";

const credential = z.string().trim().min(1).max(512).regex(/^\S+$/);
const recipient = z.string().trim().email();

function robotUrl(provider: "feishu" | "wecom") {
  return z.string().trim().max(2048).refine(value => {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return false;
    }
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return false;
    if (provider === "wecom") {
      return url.hostname === "qyapi.weixin.qq.com" && url.pathname === "/cgi-bin/webhook/send" &&
        !!url.searchParams.get("key")?.trim();
    }
    return ["open.feishu.cn", "open.larksuite.com"].includes(url.hostname) &&
      /^\/open-apis\/bot\/(?:v2\/)?hook\/[\w-]+$/.test(url.pathname);
  });
}

// 测试只接收当前渠道的凭据，消息内容和发送目标的服务域名由服务端确定。
export const channelTestSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("telegram"),
    config: z.object({
      botToken: credential.regex(/^\d+:[\w-]+$/),
      chatId: z.string().trim().min(1).max(128),
    }),
  }),
  z.object({
    type: z.literal("resend"),
    config: z.object({
      apiKey: credential,
      from: z.string().max(320),
      fromName: z.string().optional(),
      to: z.string().max(4096).refine(value => value.split(",").every(email => recipient.safeParse(email).success)),
    }).refine(config => !!formatSender(config)),
  }),
  z.object({ type: z.literal("feishu"), config: z.object({ webhookUrl: robotUrl("feishu") }) }),
  z.object({ type: z.literal("wecom"), config: z.object({ webhookUrl: robotUrl("wecom") }) }),
]);

export type ChannelTest = z.infer<typeof channelTestSchema>;
