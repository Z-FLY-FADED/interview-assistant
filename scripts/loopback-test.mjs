import { _electron as electron } from "playwright";
import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";
const env = {
  ...process.env,
  COPILOT_DATA_DIR: resolve(".test-data", `loopback-${Date.now()}`),
};
delete env.ELECTRON_RUN_AS_NODE;
const packaged=process.env.COPILOT_PACKAGED_EXE;
const app = await electron.launch({executablePath:packaged,args:packaged?[]:["."],env});
try {
  const page = await app.firstWindow();
  await page.getByLabel("悬浮问题").waitFor();
  const result = await page.evaluate(async () => {
    const sources = await window.copilot.call("sources");
    const screen = sources.find((s) => s.id.startsWith("screen:"));
    if (!screen) throw new Error("No screen source");
    await window.copilot.call("audio-grant", screen.id);
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: true,
    });
    const tracks = stream
      .getAudioTracks()
      .map((t) => ({ kind: t.kind, state: t.readyState }));
    stream.getTracks().forEach((t) => t.stop());
    if (!tracks.length || tracks.some((t) => t.state !== "live"))
      throw new Error("No live loopback audio track");
    return {
      status: "passed",
      tracks,
      note: "Windows loopback returns live audio track; no audio stored; real meeting intelligibility not tested",
    };
  });
  console.log(JSON.stringify(result));
  await writeFile(
    "output/qa/loopback-results.json",
    JSON.stringify(result, null, 2),
  );
} catch (e) {
  await writeFile(
    "output/qa/loopback-results.json",
    JSON.stringify({ status: "failed", error: e.message }, null, 2),
  );
  throw e;
} finally {
  await app.close();
}
