import type { Capture } from "../shared/types";
export function CaptureAttachment({
  screenshot,
  attached,
  enabled,
  disabled,
  onCapture,
  onAttach,
  onRemove,
}: {
  screenshot?: Capture;
  attached?: Capture;
  enabled: boolean;
  disabled: boolean;
  onCapture?: () => void;
  onAttach: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="capture-attachment">
      <div className="button-row">
        {onCapture && (
          <button disabled={disabled} onClick={onCapture}>
            截取图片预览
          </button>
        )}
        {screenshot && (
          <button disabled={disabled || !enabled} onClick={onAttach}>
            确认附图到下一次手动提问
          </button>
        )}
        {attached && <button onClick={onRemove}>移除附图</button>}
      </div>
      {screenshot && (
        <img src={screenshot.image} alt="将发送前的本地截图预览" />
      )}
      <p className="muted">
        {attached
          ? `已附加 ${attached.width} × ${attached.height} 图片，仅用于下一次手动提问。`
          : "图片当前只保存在内存中，不会自动发送。"}
        {!enabled ? " 请先在设置确认当前模型支持图片输入。" : ""}
      </p>
    </div>
  );
}
