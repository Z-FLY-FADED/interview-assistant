import { createCanvas, loadImage } from "@napi-rs/canvas";
import { mkdir, writeFile } from "node:fs/promises";
await mkdir("build", { recursive: true });
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256"><rect x="8" y="8" width="240" height="240" rx="62" fill="#b8a5ee"/><path d="M60 87h29v82H60zm53-30h29v142h-29zm54 42h29v58h-29z" fill="#282239"/><circle cx="194" cy="65" r="11" fill="#fff"/></svg>';
await writeFile("build/icon.svg", svg);
const image = await loadImage(Buffer.from(svg));
const sizes = [16, 32, 48, 256];
const pngs = [];
for (const size of sizes) {
  const c = createCanvas(size, size);
  c.getContext("2d").drawImage(image, 0, 0, size, size);
  pngs.push(c.toBuffer("image/png"));
}
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
pngs.forEach((png, i) => {
  const p = 6 + 16 * i,
    size = sizes[i];
  header[p] = size === 256 ? 0 : size;
  header[p + 1] = header[p];
  header.writeUInt16LE(1, p + 4);
  header.writeUInt16LE(32, p + 6);
  header.writeUInt32LE(png.length, p + 8);
  header.writeUInt32LE(offset, p + 12);
  offset += png.length;
});
await writeFile("build/icon.ico", Buffer.concat([header, ...pngs]));
await writeFile("build/icon.png", pngs.at(-1));
