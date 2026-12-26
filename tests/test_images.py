"""What the scheduled jobs carry in their images."""

import ast
from pathlib import Path
import unittest

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"


class Images(unittest.TestCase):
    def test_an_image_holds_every_module_that_its_programs_import(self):
        reader = {Path(line.split()[-1]).stem for line in (SCRIPTS / "research-reader.sha256").read_text().splitlines()}
        # The files of the paper reader come from the research repository. The build compares each with its fingerprint in the list.
        taken = {Path(name).stem for line in (SCRIPTS / "Dockerfile.corpus").read_text().splitlines() if line.startswith("COPY ")
                 for name in line.split() if name.endswith(".py")}
        self.assertEqual(reader, {name for name in taken if not (SCRIPTS / f"{name}.py").exists()})
        for recipe in SCRIPTS.glob("Dockerfile.*"):
            held = {Path(name).stem for line in recipe.read_text().splitlines() if line.startswith("COPY ") for name in line.split() if name.endswith(".py")}
            for program in held:
                path = SCRIPTS / f"{program}.py"
                for node in ast.parse(path.read_text()).body if path.exists() else ():
                    names = [a.name for a in node.names] if isinstance(node, ast.Import) else [node.module] if isinstance(node, ast.ImportFrom) else []
                    for name in names:
                        if name in reader or (SCRIPTS / f"{name}.py").exists():
                            self.assertIn(name, held, f"{recipe.name}: {program}.py imports {name}.py")


if __name__ == "__main__":
    unittest.main()
