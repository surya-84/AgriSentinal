from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.config import DEFAULT_ZIP_PATH, PLANT_IMAGE_SIZE, RANDOM_SEED
from app.services.dataset_service import prepare_and_split_dataset

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract, audit, deduplicate, resize, and split PlantVillage dataset.")
    parser.add_argument("--zip-path", type=Path, default=DEFAULT_ZIP_PATH)
    parser.add_argument("--variant", type=str, default="color", help="Dataset variant: color | grayscale | segmented")
    parser.add_argument("--image-size", type=int, default=PLANT_IMAGE_SIZE)
    parser.add_argument("--seed", type=int, default=RANDOM_SEED)
    parser.add_argument("--force-extract", action="store_true")
    args = parser.parse_args()

    report = prepare_and_split_dataset(
        zip_path=args.zip_path,
        preferred_variant=args.variant,
        image_size=args.image_size,
        seed=args.seed,
        force_extract=args.force_extract,
    )
    print(
        f"Dataset ready: {report['total_valid_images']} images, {report['num_classes']} classes, "
        f"splits={report['split_sizes']}, imbalance={report['class_imbalance']['imbalance_ratio']}x"
    )


if __name__ == "__main__":
    main()
