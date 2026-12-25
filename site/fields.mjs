// arXiv's primary categories in plain words. An unlisted code is shown as arXiv gives it.
const FIELDS = {
  "math-ph": "Mathematical physics", "math.MP": "Mathematical physics", "math.AP": "Partial differential equations",
  "math.PR": "Probability", "math.ST": "Statistics", "stat.TH": "Statistics", "stat.ML": "Machine learning",
  "stat.ME": "Statistical methods", "stat.AP": "Applied statistics", "stat.CO": "Statistical computing",
  "cs.LG": "Machine learning", "cs.AI": "Artificial intelligence", "cs.CV": "Computer vision", "cs.CL": "Language",
  "cs.IT": "Information theory", "math.IT": "Information theory", "cs.DS": "Algorithms", "cs.CC": "Computational complexity",
  "cs.CR": "Security and privacy", "cs.FL": "Formal languages", "cs.NE": "Neural computing", "cs.SY": "Control",
  "eess.SP": "Signal processing", "eess.IV": "Image processing", "eess.SY": "Control", "math.OC": "Optimisation",
  "math.NA": "Numerical analysis", "cs.NA": "Numerical analysis", "math.FA": "Functional analysis", "math.CA": "Analysis",
  "math.GR": "Group theory", "math.RA": "Algebra", "math.CO": "Combinatorics", "math.MG": "Geometry", "math.DG": "Geometry",
  "math.GM": "Mathematics", "math.SP": "Spectral theory", "math.DS": "Dynamical systems", "math.NT": "Number theory",
  "physics.optics": "Optics", "physics.class-ph": "Classical physics", "physics.comp-ph": "Computational physics",
  "physics.ao-ph": "Atmospheric physics", "physics.geo-ph": "Geophysics", "physics.data-an": "Data analysis",
  "physics.acoustics": "Acoustics", "physics.app-ph": "Applied physics", "physics.ins-det": "Instruments",
  "physics.flu-dyn": "Fluid dynamics", "cond-mat.dis-nn": "Disordered systems", "cond-mat.stat-mech": "Statistical mechanics",
  "cond-mat.mtrl-sci": "Materials", "cond-mat.mes-hall": "Condensed matter", "cond-mat.soft": "Soft matter",
  "quant-ph": "Quantum physics", "gr-qc": "Gravitation", "hep-th": "High-energy theory", "hep-ph": "Particle physics",
  "astro-ph.IM": "Astronomical instruments", "astro-ph.CO": "Cosmology", "astro-ph.GA": "Galaxies",
  "astro-ph.SR": "Stars", "astro-ph.EP": "Planets", "astro-ph.HE": "High-energy astrophysics", "q-bio.NC": "Neuroscience",
  "nlin.CD": "Chaos", "econ.EM": "Econometrics",
};
export const fieldName = (code) => FIELDS[code] || code || "Unclassified";
