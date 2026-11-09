import { _electron as electron } from "playwright";
import { resolve } from "node:path";
const env = {
  ...process.env,
  COPILOT_DATA_DIR: resolve(".test-data", `clipboard-probe-${Date.now()}`),
};
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({ args: ["."], env });
try {
  const p = await app.firstWindow();
  await p.getByLabel("悬浮问题").waitFor();
  const result = await app.evaluate(async ({ clipboard, session }) => {
    const value = "copilot-clipboard-probe";
    const before = typeof clipboard.writeText;
    await clipboard.writeText(value);
    const first = await clipboard.readText();
    const firstItems =
      typeof clipboard.read === "function" ? await clipboard.read() : [];
    const permissionEvents = [];
    session.defaultSession.setPermissionCheckHandler((wc, permission) => {
      permissionEvents.push({
        kind: "check",
        permission,
        hasContents: Boolean(wc),
      });
      return true;
    });
    session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
      permissionEvents.push({
        kind: "request",
        permission,
        hasContents: Boolean(wc),
      });
      cb(true);
    });
    await clipboard.writeText(value);
    const second = await clipboard.readText();
    return {
      before,
      firstType: typeof first,
      firstLength: first.length,
      firstEqual: first === value,
      firstItems: firstItems.map((x) => ({ types: x.types })),
      secondLength: second.length,
      secondEqual: second === value,
      permissionEvents,
    };
  });
  const browser = await p.evaluate(async () => {
    try {
      await navigator.clipboard.writeText("copilot-browser-clipboard-probe");
      const text = await navigator.clipboard.readText();
      return {
        equal: text === "copilot-browser-clipboard-probe",
        length: text.length,
      };
    } catch (e) {
      return { error: e.message };
    }
  });
  console.log(JSON.stringify({ result, browser }, null, 2));
} finally {
  await app.close();
}
