const port = process.parentPort;
const {repairAmbiguousOptionLabels} = require('./ocr-labels.cjs');
const fatal = (error) => {
  try {
    port.postMessage({ fatal: String(error?.message || error).slice(0, 500) });
  } finally {
    process.exit(1);
  }
};
process.on("uncaughtException", fatal);
process.on("unhandledRejection", fatal);
(async () => {
  const { createWorker } = require(process.argv[2]);
  const worker = await createWorker(["eng", "chi_sim"], 1, {
    langPath: process.argv[3],
    cacheMethod: "none",
    gzip: true,
    errorHandler: fatal,
  });
  await worker.setParameters({
    tessedit_pageseg_mode: "11",
    preserve_interword_spaces: "1",
  });
  port.on("message", async (event) => {
    const { id, image } = event.data;
    try {
      const bytes=Buffer.from(image);
      const { data } = await worker.recognize(bytes, {}, {blocks:true});
      let text=data.text.trim();
      if (/单\s*选|多\s*选|选择题/.test(text) && /^[ \t]*[人八入]\s*[.、．]/m.test(text)) {
        const lines=d=>d.blocks?.flatMap(b=>b.paragraphs.flatMap(p=>p.lines))||[];
        try {
          await worker.reinitialize('eng');
          await worker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1'});
          const second=await worker.recognize(bytes, {}, {blocks:true});
          text=repairAmbiguousOptionLabels(text,lines(data),lines(second.data));
        } finally {
          await worker.reinitialize(['eng','chi_sim']);
          await worker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1'});
        }
      }
      port.postMessage({ id, text });
    } catch (error) {
      port.postMessage({
        id,
        error: String(error.message || error).slice(0, 500),
      });
    }
  });
  port.postMessage({ ready: true });
})().catch(fatal);
