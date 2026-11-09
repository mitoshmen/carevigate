"""CPU-only inference for the pinned dental YOLOv8 artifact. No model downloads."""
import hashlib
import json
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent
_session = None
_names = None
_lock = threading.Lock()


def available():
    import importlib.util
    return (ROOT / 'best.onnx').is_file() and (ROOT / 'best-onnx.json').is_file() and importlib.util.find_spec('onnxruntime') is not None


def loaded():
    return _session is not None


def session():
    global _session, _names
    if _session is None:
        import onnxruntime as ort
        ort.disable_telemetry_events()
        manifest = json.loads((ROOT / 'best-onnx.json').read_text())
        artifact = ROOT / 'best.onnx'
        if hashlib.sha256(artifact.read_bytes()).hexdigest() != manifest['sha256']:
            raise ValueError('model_checksum_mismatch')
        options = ort.SessionOptions()
        options.intra_op_num_threads = 1
        options.inter_op_num_threads = 1
        options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_EXTENDED
        _session = ort.InferenceSession(str(artifact), sess_options=options, providers=['CPUExecutionProvider'])
        _names = manifest['names']
    return _session, _names


def nms(boxes, scores, labels, threshold=0.45):
    import numpy as np
    order = np.argsort(-scores, kind='stable')
    keep = []
    while order.size and len(keep) < 30:
        i = int(order[0]); keep.append(i); order = order[1:]
        if not order.size:
            break
        left = np.maximum(boxes[i, :2], boxes[order, :2])
        right = np.minimum(boxes[i, 2:], boxes[order, 2:])
        intersection = np.prod(np.maximum(0, right - left), axis=1)
        area = np.prod(np.maximum(0, boxes[i, 2:] - boxes[i, :2]))
        areas = np.prod(np.maximum(0, boxes[order, 2:] - boxes[order, :2]), axis=1)
        iou = intersection / np.maximum(area + areas - intersection, 1e-7)
        order = order[(labels[order] != labels[i]) | (iou <= threshold)]
    return keep


def predict(image):
    import numpy as np
    from PIL import Image
    width, height = image.size
    ratio = min(640 / width, 640 / height)
    size = (round(width * ratio), round(height * ratio))
    left, top = (640 - size[0]) // 2, (640 - size[1]) // 2
    canvas = Image.new('RGB', (640, 640), (114, 114, 114))
    canvas.paste(image.resize(size, Image.Resampling.BILINEAR), (left, top))
    tensor = np.asarray(canvas, dtype=np.float32).transpose(2, 0, 1)[None] / 255.0
    tensor = np.ascontiguousarray(tensor)
    with _lock:
        model, names = session()
        output = model.run(None, {model.get_inputs()[0].name: tensor})[0]
    if output.ndim != 3 or output.shape[0] != 1 or output.shape[1] != 4 + len(names):
        raise ValueError('unsupported_model_output')
    raw = output[0].T
    labels = np.argmax(raw[:, 4:], axis=1)
    scores = np.max(raw[:, 4:], axis=1)
    selected = np.isfinite(raw).all(axis=1) & (scores >= 0.35)
    raw, labels, scores = raw[selected], labels[selected], scores[selected]
    if not len(raw):
        return []
    boxes = np.column_stack((raw[:, 0] - raw[:, 2] / 2, raw[:, 1] - raw[:, 3] / 2,
                             raw[:, 0] + raw[:, 2] / 2, raw[:, 1] + raw[:, 3] / 2))
    boxes[:, [0, 2]] = np.clip((boxes[:, [0, 2]] - left) / ratio, 0, width)
    boxes[:, [1, 3]] = np.clip((boxes[:, [1, 3]] - top) / ratio, 0, height)
    valid = (boxes[:, 2] > boxes[:, 0]) & (boxes[:, 3] > boxes[:, 1])
    boxes, labels, scores = boxes[valid], labels[valid], scores[valid]
    keep = nms(boxes, scores, labels)
    return [dict(id=str(j + 1), x1=round(float(boxes[i, 0])), y1=round(float(boxes[i, 1])),
                 x2=round(float(boxes[i, 2])), y2=round(float(boxes[i, 3])),
                 label=str(names[str(int(labels[i]))]), conf=round(float(scores[i]), 3))
            for j, i in enumerate(keep)]
