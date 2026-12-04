"""Public verifier for independently assessed scientific errors."""
from .referee_service import verify_referee_service


def verify_error_service(db, record, manifest, release):
    if "error_review" not in record["content"]:
        raise ValueError("Missing error assessment")
    return verify_referee_service(db, record, manifest, release)
