export function validateImageAttachment(
  input: { image?: unknown; imageConsent?: unknown },
  enabled: boolean,
): string | undefined {
  if (input.image === undefined) return undefined;
  if (!enabled)
    throw new Error("图片输入未启用，请先确认所选服务及模型支持图片输入");
  if (input.imageConsent !== true) throw new Error("发送图片需要本次附图确认");
  if (
    typeof input.image !== "string" ||
    !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(input.image) ||
    input.image.length > 11_200_000
  )
    throw new Error("仅支持不超过 8 MB 的本地 PNG 选区截图");
  const bytes = Buffer.from(
    input.image.slice(input.image.indexOf(",") + 1),
    "base64",
  );
  if (
    bytes.length < 24 ||
    bytes.length > 8_000_000 ||
    !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    throw new Error("PNG 图片无效或过大");
  const width = bytes.readUInt32BE(16),
    height = bytes.readUInt32BE(20);
  if (
    width < 1 ||
    height < 1 ||
    width > 8192 ||
    height > 8192 ||
    width * height > 20_000_000
  )
    throw new Error("截图尺寸超限，请缩小题目选区");
  return input.image;
}
