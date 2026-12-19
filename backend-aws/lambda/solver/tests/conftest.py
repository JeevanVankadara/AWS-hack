import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parent.parent)]

# The hall the solver uses in AWS is read from DynamoDB, which is filled from this file.
HALL_FILE = Path(__file__).parents[3] / "hall" / "hall-layout.json"

import solver  # noqa: E402

solver.load_hall_file(HALL_FILE)
