"""Explicit offline fine-tuning; requires a de-identified YOLO dataset YAML."""
import argparse
from pathlib import Path
from ultralytics import YOLO

parser = argparse.ArgumentParser(description='Fine-tune dental X-ray YOLO weights. Does not deploy the result.')
parser.add_argument('--data', type=Path, required=True)
parser.add_argument('--epochs', type=int, default=50)
parser.add_argument('--device', default='cpu')
parser.add_argument('--output', type=Path, default=Path('/workspace/dental-training'))
args = parser.parse_args()
if not args.data.is_file():
    parser.error('--data must point to a local dataset YAML')
if args.epochs < 1:
    parser.error('--epochs must be positive')
model = YOLO(str(Path(__file__).parent / 'best.pt'))
model.train(data=str(args.data.resolve()), epochs=args.epochs, imgsz=640,
            device=args.device, workers=2, project=str(args.output), name='dental', exist_ok=False)
# Evaluate on a held-out validation split. Never automatically replace deployed weights.
model.val(data=str(args.data.resolve()), device=args.device)
