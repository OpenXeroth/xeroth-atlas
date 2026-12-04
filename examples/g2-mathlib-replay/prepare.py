"""Recreate the exact replay sources from the retained research inputs."""
import argparse
import hashlib
import json
from pathlib import Path


def verified(path, expected):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f"Input differs from receipt: {path.name}")
    return data


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("protocol", type=Path)
    p.add_argument("proof", type=Path)
    p.add_argument("support", type=Path)
    p.add_argument("output", type=Path, help="new directory for the replay inputs")
    args = p.parse_args()
    here = Path(__file__).parent
    receipt = json.loads((here / "receipt.json").read_text())
    protocol = json.loads(verified(args.protocol, receipt["research_inputs"]["protocol"]["sha256"]))
    term = verified(args.proof, receipt["research_inputs"]["proof"]["sha256"])
    support = verified(args.support, receipt["trusted_module_sha256"])
    imports = "".join(f"import {module}\n" for module in protocol["imports"])
    declaration = (imports + "\nset_option autoImplicit false\n\n" +
                   f'theorem {protocol["target_name"]} : {protocol["target"]} := ').encode()
    challenge = declaration + b"by sorry\n"
    solution = declaration + term
    if challenge != verified(here / "Challenge.lean", receipt["challenge_sha256"]):
        raise ValueError("Frozen challenge differs from protocol")
    if hashlib.sha256(solution).hexdigest() != receipt["solution_sha256"]:
        raise ValueError("Wrapped proof differs from replay")
    changed = challenge.replace(b"12 * Real.pi", b"13 * Real.pi")
    if changed == challenge:
        raise ValueError("Coefficient control does not change the target")
    args.output.mkdir()
    for name, data in [("Challenge.lean", challenge), ("Solution.lean", solution),
                       ("ObservableProperties.lean", support), ("ChangedCoefficient.lean", changed),
                       ("Unproved.lean", challenge)]:
        (args.output / name).write_bytes(data)


if __name__ == "__main__":
    main()
