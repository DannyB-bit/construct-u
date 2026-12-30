#!/usr/bin/env python3
"""Construct U — FastOptionRAG (Trinity v3).

Sub-second, multi-query academic & reference Option-RAG engine designed for
frontier reasoning, science, math, humanities, and multiple-choice questions.
Uses Python 3.9 stdlib only (gzip + thread-local HTTPS keep-alive pool).
"""
from __future__ import annotations

import concurrent.futures
import gzip
import html
import http.client
import json
import math
import re
import sys
import threading
import time
from collections import Counter, defaultdict
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple
from urllib.parse import quote, urlencode

USER_AGENT = "ConstructU/1.33 (+https://TheAiCollective.art; mailto:research@theaicollective.art)"

# Strict anti-contamination patterns: never retrieve HLE itself or its mirrors.
CONTAMINATION_RE = re.compile(
    r"(?:cais/hle|humanity['’`]?s\s+last\s+exam|humanitys?_last_exam|hle[-_](?:diamond|rolling)|hle:3r2s:|scale\.com/leaderboard/humanity|openfrontier[-_]?10k|aimar00/openfrontier)",
    re.I,
)

# Generic English filler words that often leak into queries from prose/instructions
STOPWORDS = {
    "a", "an", "the", "and", "or", "but", "if", "then", "else", "when", "at", "by", "for", "with",
    "about", "against", "between", "into", "through", "during", "before", "after", "above", "below",
    "to", "from", "up", "down", "in", "out", "on", "off", "over", "under", "again", "further", "once",
    "here", "there", "where", "why", "how", "all", "any", "both", "each", "few", "more", "most",
    "other", "some", "such", "no", "nor", "not", "only", "own", "same", "so", "than", "too", "very",
    "can", "will", "just", "should", "now", "is", "are", "was", "were", "be", "been", "being", "have",
    "has", "had", "having", "do", "does", "did", "doing", "of", "as", "that", "this", "these", "those",
    "which", "who", "whom", "whose", "what", "it", "its", "they", "them", "their", "we", "our", "you",
    "your", "he", "him", "his", "she", "her", "would", "could", "may", "might", "must", "shall",
    "let", "suppose", "consider", "given", "find", "compute", "calculate", "determine", "show",
    "prove", "following", "statement", "statements", "true", "false", "correct", "incorrect",
    "best", "answer", "choice", "choices", "option", "options", "select", "identify", "value",
    "number", "many", "much", "exact", "form", "express", "terms", "give", "state", "name", "using",
    "used", "use", "one", "two", "three", "four", "five", "first", "second", "third", "last",
    "according", "respect", "called", "known", "define", "defined", "let's", "assume", "assuming",
    "question", "problem", "solution", "explain", "hint", "note", "write", "respond", "output",
    "only", "final", "please", "also", "such", "may", "however", "therefore", "thus", "hence",
    "whether", "either", "neither", "always", "never", "exactly", "approximately", "nearest",
    "integer", "real", "complex", "positive", "negative", "non", "per", "via", "etc",
    "every", "consisting", "necessarily", "property", "infinitely", "completely", "previous",
    "otherwise", "appropriate", "instance", "publicly", "himself", "herself", "itself", "people",
    "acquired", "corresponding", "larger", "smaller", "format", "clues", "below", "year", "years",
    "character", "message", "decrypt", "space", "elements", "element", "points", "point",
    "finite", "infinite", "set", "sets", "function", "functions", "space", "spaces",
}

GENERIC_OPTION_WORDS = STOPWORDS | {
    "yes", "none", "all", "above", "below", "both", "neither", "cannot", "determined",
    "possible", "impossible", "always", "sometimes", "never", "equal", "greater", "less",
    "increase", "increases", "decrease", "decreases", "same", "different", "zero", "infinity",
}

DOMAIN_KEYWORDS: Dict[str, Tuple[str, ...]] = {
    "math": (
        "theorem", "lemma", "manifold", "group", "ring", "field", "module", "algebra", "topology",
        "homotopy", "homology", "cohomology", "functor", "category", "sheaf", "polynomial", "prime",
        "modular", "integral", "derivative", "eigenvalue", "matrix", "determinant", "combinator",
        "graph", "chromatic", "bijection", "isomorph", "congruen", "residue", "zeta", "riemann",
        "banach", "hilbert", "lebesgue", "measure", "martingale", "markov", "stochastic", "galois",
        "elliptic", "variety", "scheme", "knot", "braid", "simplex", "polytope", "lattice",
        "invariant", "hyperbolic", "geodesic", "differential", "ode", "pde", "laplac", "fourier",
    ),
    "physics": (
        "quantum", "hamiltonian", "lagrangian", "fermion", "boson", "photon", "phonon", "electron",
        "proton", "neutron", "quark", "lepton", "spin", "entangle", "wavefunction", "schrodinger",
        "dirac", "feynman", "renormaliz", "gauge", "su(", "so(", "lorentz", "relativ", "spacetime",
        "schwarzschild", "black hole", "cosmolog", "hubble", "entropy", "thermodynam", "boltzmann",
        "partition function", "magnetic", "electric", "dielectric", "plasma", "optics", "diffract",
        "interfer", "superconduct", "topological insulator", "band gap", "crystal", "brillouin",
        "scattering", "cross section", "decay", "energy", "momentum", "angular", "kinetic", "potential",
    ),
    "biology_medicine": (
        "protein", "gene", "genome", "dna", "rna", "mrna", "trna", "crispr", "exon", "intron",
        "promoter", "transcription", "translation", "ribosome", "enzyme", "kinase", "phosphat",
        "receptor", "ligand", "antibody", "antigen", "cytokine", "interleukin", "macrophage",
        "neuron", "synapse", "axon", "cortex", "hippocampus", "cell", "mitosis", "meiosis",
        "apoptosis", "cancer", "tumor", "carcinoma", "syndrome", "disease", "patient", "clinical",
        "diagnosis", "therapy", "vaccine", "virus", "bacteri", "fungus", "parasite", "species",
        "genus", "phylogen", "clade", "evolution", "allele", "mutation", "phenotype", "genotype",
        "chromosome", "metabol", "glycolys", "atp", "mitochondri", "immune", "pathway", "assay",
    ),
    "chemistry": (
        "molecule", "molecular", "reaction", "reagent", "catalyst", "catalytic", "synthesis",
        "oxidation", "reduction", "redox", "acid", "base", "ph ", "pka", "buffer", "molar",
        "enthalpy", "gibbs", "isomer", "enantiomer", "diastereomer", "stereochem", "chiral",
        "alkene", "alkyne", "alkane", "aromatic", "benzene", "ester", "amide", "ketone", "aldehyde",
        "carbonyl", "nucleophil", "electrophil", "pericyclic", "diels-alder", "nmr", "spectroscop",
        "ir spectrum", "orbital", "homo", "lumo", "hybridiz", "coordination", "chelate", "ligand",
        "complex", "precipitat", "titrat", "stoichiometr", "polymer", "solubility", "compound",
        "iupac", "bromin", "chlorin", "fluorin", "organometall", "suzuki", "grignard", "wittig",
    ),
    "cs_ai": (
        "algorithm", "complexity", "np-complete", "np-hard", "turing", "automata", "grammar",
        "compiler", "kernel", "mutex", "semaphore", "deadlock", "cache", "pipeline", "tcp", "udp",
        "http", "tls", "cryptograph", "rsa", "aes", "sha-", "hash", "merkle", "blockchain",
        "neural", "transformer", "attention", "gradient", "backprop", "loss function", "regulariz",
        "bayesian", "reinforcement", "mdp", "q-learning", "database", "sql", "b-tree", "trie",
        "segment tree", "dynamic programming", "dijkstra", "spanning tree", "flow network", "sat",
        "verilog", "fpga", "cache line", "virtual memory", "linux", "posix", "rust", "python",
        "c++", "assembly", "opcode", "qubit", "circuit", "gate", "bitwise",
    ),
    "humanities_history": (
        "century", "dynasty", "empire", "kingdom", "republic", "treaty", "war", "battle", "king",
        "queen", "emperor", "pope", "pharaoh", "roman", "greek", "byzantine", "ottoman", "medieval",
        "renaissance", "reformation", "enlightenment", "ancient", "bronze age", "latin", "sanskrit",
        "hebrew", "arabic", "cuneiform", "hieroglyph", "manuscript", "codex", "folio", "poem",
        "novel", "play", "sonnet", "composer", "symphony", "opera", "painting", "sculptur",
        "architect", "cathedral", "philosoph", "kant", "hegel", "aristotle", "plato", "descartes",
        "wittgenstein", "linguist", "phoneme", "morpheme", "syntax", "etymolog", "dialect",
        "inscription", "epigraph", "archive", "chronicle", "histor", "mytholog", "religion",
        "chess", "fen ", "mate in", "grandmaster", "cipher", "enigma", "crossword",
    ),
    "law_econ_social": (
        "statute", "constitution", "supreme court", "amendment", "tort", "contract", "plaintiff",
        "defendant", "jurisdiction", "precedent", "doctrine", "common law", "equity", "copyright",
        "patent", "trademark", "gdp", "inflation", "monetary", "fiscal", "elasticity", "nash",
        "equilibrium", "utility", "pareto", "auction", "game theory", "macroeconom", "microeconom",
        "regression", "econometr", "instrumental variable", "difference-in-differences", "census",
        "electoral", "parliament", "senate", "treaty", "un charter", "wto", "tariff",
    ),
}

SE_SITE_BY_DOMAIN = {
    "math": "math",
    "physics": "physics",
    "biology_medicine": "biology",
    "chemistry": "chemistry",
    "cs_ai": "cs",
    "humanities_history": "history",
    "law_econ_social": "economics",
    "general": "math",
}

LATEX_SYMBOLS = {
    "alpha": "alpha", "beta": "beta", "gamma": "gamma", "delta": "delta", "epsilon": "epsilon",
    "varepsilon": "epsilon", "zeta": "zeta", "eta": "eta", "theta": "theta", "iota": "iota",
    "kappa": "kappa", "lambda": "lambda", "mu": "mu", "nu": "nu", "xi": "xi", "pi": "pi",
    "rho": "rho", "sigma": "sigma", "tau": "tau", "upsilon": "upsilon", "phi": "phi",
    "varphi": "phi", "chi": "chi", "psi": "psi", "omega": "omega",
    "Gamma": "Gamma", "Delta": "Delta", "Theta": "Theta", "Lambda": "Lambda", "Xi": "Xi",
    "Pi": "Pi", "Sigma": "Sigma", "Phi": "Phi", "Psi": "Psi", "Omega": "Omega",
    "infty": "infinity", "mathbb": "", "mathcal": "", "mathfrak": "", "mathrm": "",
    "mathbf": "", "text": "", "textit": "", "textbf": "", "operatorname": "", "emph": "",
    "pmod": "mod", "bmod": "mod", "equiv": "=", "approx": "~", "neq": "!=", "leq": "<=",
    "geq": ">=", "le": "<=", "ge": ">=", "in": " in ", "notin": " not in ", "subset": " subset ",
    "subseteq": " subset ", "cup": " union ", "cap": " intersect ", "times": "x", "cdot": "*",
    "oplus": "+", "otimes": "x", "to": "->", "rightarrow": "->", "Rightarrow": "=>",
    "iff": "<=>", "forall": "for all", "exists": "exists", "partial": "d", "nabla": "nabla",
    "sum": "sum", "prod": "prod", "int": "integral", "lim": "lim", "sqrt": "sqrt",
    "frac": "", "dfrac": "", "tfrac": "", "binom": "binom", "choose": "choose",
    "left": "", "right": "", "big": "", "Big": "", "bigg": "", "Bigg": "",
    "quad": " ", "qquad": " ", "hspace": "", "vspace": "",
}

GHOST_LATEX_RE = re.compile(r"\\([A-Za-z]+)")
MC_HEADER_RE = re.compile(r"(?:^|\n)\s*(?:Answer\s+Choices|Choices|Options)\s*:\s*\n?", re.I)
MC_LINE_RE = re.compile(r"^\s*(?:\(([A-J])\)|([A-J])[.):])\s+(.+)$")
INLINE_OPT_RE = re.compile(r"(?:^|\s)\(([A-J])\)\s+")
YEAR_RE = re.compile(r"\b(1[0-9]{3}|20[0-2][0-9])\b")
NUM_RE = re.compile(r"(?<![A-Za-z0-9_])[-+]?\d+(?:,\d{3})*(?:\.\d+)?(?:\s*(?:/\s*\d+|%|e[-+]?\d+))?(?![A-Za-z0-9_])")
TOKEN_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9'_-]{1,}")
SENT_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9(\[\"'])|\n+")


def is_contaminated(text: str, url: str = "") -> bool:
    if url and CONTAMINATION_RE.search(url):
        return True
    if text and CONTAMINATION_RE.search(text):
        return True
    return False


def clean_latex(text: str) -> str:
    s = str(text or "")
    if not s:
        return ""
    s = s.replace("\r\n", "\n").replace("\r", "\n")
    # Convert \frac{a}{b} -> (a/b)
    s = re.sub(r"\\[dt]?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}", r"\1/\2", s)
    # Unwrap \text{...}, \mathrm{...}, \operatorname{...}, \mathbb{...}, etc.
    for _ in range(3):
        s_new = re.sub(
            r"\\(?:text|textit|textbf|mathrm|mathbf|mathit|mathbb|mathcal|mathfrak|operatorname|emph|mbox|operatorname\*)\s*\{([^{}]*)\}",
            r" \1 ",
            s,
        )
        if s_new == s:
            break
        s = s_new
    # Replace simple latex symbols
    def _rep_sym(m: re.Match) -> str:
        cmd = m.group(1)
        if cmd in LATEX_SYMBOLS:
            return LATEX_SYMBOLS[cmd]
        return cmd
    s = GHOST_LATEX_RE.sub(_rep_sym, s)
    # Keep chemical subscripts H_2O -> H2O before stripping math subscripts like V_{bg}, a_n, GL_n
    s = re.sub(r"\b([A-Z][a-z]?)_\{?(\d+)\}?([A-Z])", r"\1\2\3", s)
    s = re.sub(r"\b([A-Za-z]+)_\{?[A-Za-z][A-Za-z0-9]*\}?", r"\1", s)
    s = re.sub(r"\b([A-Za-z]+)_\{?\d+\}?", r"\1", s)
    s = s.replace("$$", " ").replace("$", " ").replace("{", " ").replace("}", " ")
    s = s.replace("\\", " ")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def extract_mc_options(question: str, explicit_options: Optional[Sequence] = None) -> Tuple[str, List[Dict[str, str]]]:
    """Split a question into (stem, [{label, text}, ...])."""
    q = str(question or "").strip()
    if explicit_options:
        opts: List[Dict[str, str]] = []
        for idx, item in enumerate(explicit_options):
            if isinstance(item, dict):
                lbl = str(item.get("label") or chr(65 + idx)).strip().upper()[:2]
                txt = str(item.get("text") or "").strip()
            else:
                lbl = chr(65 + idx)
                txt = str(item).strip()
            if txt:
                opts.append({"label": lbl, "text": txt})
        if opts:
            return q, opts

    # Look for explicit Answer Choices: header first
    hdr = MC_HEADER_RE.search(q)
    search_start = hdr.end() if hdr else 0
    stem_prefix = q[:hdr.start()].strip() if hdr else ""
    tail = q[search_start:]

    lines = tail.split("\n")
    opts_lines: List[Dict[str, str]] = []
    first_opt_line: Optional[int] = None
    last_opt_line = -1
    cur: Optional[Dict[str, str]] = None
    for i, raw_line in enumerate(lines):
        m = MC_LINE_RE.match(raw_line)
        if m:
            lbl = (m.group(1) or m.group(2)).upper()
            txt = m.group(3).strip()
            if not opts_lines and lbl not in ("A", "B"):
                continue
            if opts_lines and ord(lbl) != ord(opts_lines[-1]["label"]) + 1:
                if ord(lbl) < ord(opts_lines[-1]["label"]):
                    break
            if first_opt_line is None:
                first_opt_line = i
            cur = {"label": lbl, "text": txt}
            opts_lines.append(cur)
            last_opt_line = i
        elif cur is not None and raw_line.strip() and not hdr:
            # Stop if paragraph clearly resumes prose after choices
            if len(raw_line.strip()) > 160 or re.match(r"^(?:Explain|Note|Justify|Respond|Final)", raw_line.strip(), re.I):
                break
            cur["text"] += " " + raw_line.strip()
            last_opt_line = i
        elif cur is not None and not raw_line.strip() and len(opts_lines) >= 2:
            # Blank line after choices usually terminates options block
            break

    if len(opts_lines) >= 2 and opts_lines[0]["label"] == "A":
        # Validate consecutive lettering (at least A, B)
        if hdr:
            stem = stem_prefix
        else:
            stem_parts = lines[:first_opt_line]
            after_parts = [l for l in lines[last_opt_line + 1:] if l.strip()]
            # Keep trailing instruction only if short? No, exclude boilerplate.
            stem = "\n".join(stem_parts).strip()
            if not stem and after_parts:
                stem = "\n".join(after_parts).strip()
        if stem:
            return stem, opts_lines

    # Inline (A) ... (B) ... fallback (only when explicit Answer Choices header or >=3 sequential)
    if hdr:
        matches = list(INLINE_OPT_RE.finditer(tail))
        if len(matches) >= 2 and matches[0].group(1) == "A":
            parsed: List[Dict[str, str]] = []
            for idx, m in enumerate(matches):
                start = m.end()
                end = matches[idx + 1].start() if idx + 1 < len(matches) else len(tail)
                lbl = m.group(1).upper()
                txt = tail[start:end].strip()
                if txt:
                    parsed.append({"label": lbl, "text": txt})
            if len(parsed) >= 2 and stem_prefix:
                return stem_prefix, parsed

    return q, []


def classify_domain(text: str) -> str:
    low = text.lower()
    scores: Dict[str, int] = {}
    for dom, kws in DOMAIN_KEYWORDS.items():
        sc = 0
        for kw in kws:
            if kw in low:
                sc += 2 if " " in kw or len(kw) >= 8 else 1
        scores[dom] = sc
    best_dom, best_sc = max(scores.items(), key=lambda x: x[1])
    return best_dom if best_sc >= 2 else "general"


def detect_expected_type(stem: str, options: Sequence[Dict[str, str]]) -> str:
    if options:
        return "mc"
    low = stem.lower()
    if re.search(r"\b(what year|in which year|when was|when did|what date|which century)\b", low):
        return "date_year"
    if re.search(r"\b(who (?:was|is|wrote|discovered|proved|invented|proposed|coined|founded|composed|painted|first)|which (?:author|mathematician|physicist|chemist|biologist|scientist|philosopher|historian|king|emperor|composer|artist|scholar))\b", low):
        return "person"
    if re.search(r"\b(how many|what is the (?:value|number|sum|product|probability|dimension|order|rank|degree|count|length|area|volume|mass|energy|temperature|wavelength|frequency|concentration|pka|ph|molecular weight|maximum|minimum|ratio|total|percentage|expected)|compute|calculate|evaluate|find the exact value)\b", low):
        return "numeric"
    if re.search(r"\b(molecular formula|chemical formula|closed-form|expression for|as a function of|formula for|equation for|what is the derivative|what is the integral)\b", low):
        return "formula"
    if re.search(r"\b(what (?:is|was|are) the name|which (?:theorem|lemma|gene|protein|enzyme|species|genus|compound|molecule|element|law|effect|principle|algorithm|protocol|language|city|country|treaty|book|novel|opera|concept|term|phenomenon|syndrome|disease|cell|organ|acid|group|ring|field|manifold))\b", low):
        return "entity_term"
    return "short_fact"


def tokenize(text: str, keep_short_caps: bool = True) -> List[str]:
    out: List[str] = []
    for tok in TOKEN_RE.findall(text):
        low = tok.lower().strip("'-_")
        if not low or low in STOPWORDS:
            continue
        if len(low) <= 2 and not (keep_short_caps and tok.isupper() and tok.isalpha()):
            continue
        if low.isdigit() and len(low) == 1:
            continue
        out.append(low)
    return out


def _score_term_for_query(term: str, freq: int, is_proper: bool, in_first_sent: bool, is_rare_sci: bool) -> float:
    sc = 0.0
    if is_proper:
        sc += 3.2
    if is_rare_sci:
        sc += 2.6
    if "-" in term:
        sc += 2.0
    sc += min(len(term), 16) * 0.22
    sc += min(freq, 3) * 0.75
    if in_first_sent:
        sc += 0.6
    if re.match(r"^\d+$", term) and not (1000 <= int(term) <= 2030):
        sc -= 2.2
    return sc


def extract_proper_phrases(text: str) -> List[str]:
    """Extract capitalized multi-word names/theorems/species/terms."""
    phrases: List[str] = []
    seen = set()
    # Skip sentence-initial common capitalized words
    for m in re.finditer(r"\b([A-Z][a-zA-Z0-9'-]+(?:\s+(?:of|de|la|von|the|and)?\s*[A-Z][a-zA-Z0-9'-]+){1,3})\b", text):
        ph = re.sub(r"\s+", " ", m.group(1)).strip()
        low = ph.lower()
        if low in seen or len(ph) < 5:
            continue
        first = ph.split()[0].lower()
        if first in STOPWORDS or first in ("answer", "choices", "consider", "suppose", "let", "given", "find", "what", "which"):
            continue
        seen.add(low)
        phrases.append(ph)
    return phrases[:8]


def extract_chemical_candidates(text: str) -> List[str]:
    cands: List[str] = []
    for m in re.finditer(r"\b([a-z0-9,-]{4,40}(?:acid|amine|amide|benzene|phenol|toluene|ketone|aldehyde|ester|ether|ol|one|ane|ene|yne|ide|ate|ine))\b", text, re.I):
        w = m.group(1).strip(".,;:")
        lw = w.lower()
        if lw in ("someone", "anyone", "everyone", "machine", "define", "determine", "combine", "examine", "imagine", "originate", "indicate", "estimate", "approximate", "eliminate", "calculate", "generate", "demonstrate", "line", "fine", "mine", "time", "state", "rate", "date", "late", "made", "side", "wide", "node", "mode", "code", "bone", "tone", "zone", "cone", "done", "none", "gone"):
            continue
        if len(w) >= 6 and lw not in cands:
            cands.append(w)
    return cands[:3]


def decompose_query(stem_raw: str, options: Sequence[Dict[str, str]], domain: str) -> Dict[str, object]:
    stem = clean_latex(stem_raw)
    first_sent = stem.split(".")[0][:300]
    first_low = first_sent.lower()

    # Keep quoted titles/terms (e.g. "The Radionist", "In the Middle, Somewhere Elevated")
    quoted_phrases: List[str] = []
    for m in re.finditer(r'["“]([^"”]{3,52})["”]', stem_raw):
        qp = re.sub(r"\s+", " ", clean_latex(m.group(1))).strip()
        if qp and not re.match(r"^(?:yes|no|true|false)$", qp, re.I):
            quoted_phrases.append(qp)
    # Keep non-ASCII CJK/Greek/Hebrew characters (e.g. Japanese kanji 謄)
    unicode_chars = re.findall(r"[\u4e00-\u9fff\u3040-\u30ff\u0370-\u03ff\u0400-\u04ff\u0590-\u05ff\u0600-\u06ff]+", stem_raw)

    proper_phrases = extract_proper_phrases(stem)
    # Merge quoted phrases first since they are the single strongest factual anchor
    for qp in reversed(quoted_phrases[:2]):
        if qp not in proper_phrases:
            proper_phrases.insert(0, qp)

    # Count raw tokens preserving case info; use Unicode-safe words
    raw_toks = re.findall(r"[A-Za-z][A-Za-z'-]{1,}|\d{4}|[\u4e00-\u9fff]+", stem_raw if unicode_chars else stem)
    # Re-scan clean stem for Latin tokens so LaTeX macros don't pollute
    latin_toks = TOKEN_RE.findall(stem)
    freq: Counter = Counter()
    proper_set = set()
    sci_set = set()
    for idx, tok in enumerate(latin_toks):
        # Skip single-letter+digit math variables like a5, gl5, s5, m_b, v1, x2, omega1, alpha2
        if re.fullmatch(r"(?:[a-z]{1,2}\d+|(?:alpha|beta|gamma|delta|omega|sigma|theta|lambda|phi|psi)\d+)", tok.lower()):
            continue
        # Skip very long IUPAC hyphen chains in general search (keep separately for PubChem)
        if len(tok) > 28 and tok.count("-") >= 2:
            continue
        low = tok.lower().strip("'-_")
        if not low or low in STOPWORDS or (len(low) <= 2 and not (tok.isupper() and len(tok) == 2)):
            continue
        if low.isdigit() and not (1000 <= int(low) <= 2030):
            continue
        if re.fullmatch(r"\d+[a-z]+|\d+x\d+", low):
            continue
        freq[low] += 1
        # Proper noun heuristic: uppercase mid-sentence or ALLCAPS acronym
        if idx > 0 and tok[0].isupper() and not raw_line_starts_sent(stem, tok):
            proper_set.add(low)
        if tok.isupper() and 2 <= len(tok) <= 6 and tok.isalpha():
            proper_set.add(low)
            sci_set.add(low)
        if re.search(r"(?:-\w+|(?:logy|morph|homot|cohom|ising|trop|phyl|pheno|geno|enzym|prote|chlor|brom|fluor|meth|eth|prop|acet|benz|cycl|hydro|oxy|poly|theo|lemma|algor|metric|space|group|field|layer|quantum|fermion|boson|landau|galois|riemann|fourier|laplace))", low):
            sci_set.add(low)

    scored_terms = sorted(
        freq.keys(),
        key=lambda t: -_score_term_for_query(t, freq[t], t in proper_set, t in first_low, t in sci_set),
    )

    # Compact 3-4 token core_q — MUCH higher Wikipedia/OpenAlex recall than 7 noisy terms!
    core_tokens: List[str] = []
    seen_core = set()
    if unicode_chars:
        core_tokens.append(unicode_chars[0][:6])
        seen_core.add(unicode_chars[0][:6])
    if quoted_phrases:
        for t in quoted_phrases[0].split()[:4]:
            tl = t.lower()
            if tl not in seen_core and tl not in STOPWORDS:
                core_tokens.append(t)
                seen_core.add(tl)
    elif proper_phrases:
        for t in proper_phrases[0].split()[:3]:
            tl = t.lower()
            if tl not in seen_core and tl not in STOPWORDS:
                core_tokens.append(t)
                seen_core.add(tl)
    for t in scored_terms:
        if len(core_tokens) >= 4:
            break
        if t not in seen_core:
            core_tokens.append(t)
            seen_core.add(t)
    core_q = " ".join(core_tokens[:4]).strip()

    # Build body_q (focused 4-5 token secondary query with slightly broader sci/proper terms)
    body_tokens: List[str] = []
    seen_body = set()
    if len(proper_phrases) >= 2:
        for ph in proper_phrases[1:3]:
            for t in ph.split()[:3]:
                tl = t.lower()
                if tl not in seen_body and tl not in STOPWORDS and len(body_tokens) < 4:
                    body_tokens.append(t)
                    seen_body.add(tl)
    years = YEAR_RE.findall(stem)
    for t in scored_terms:
        if len(body_tokens) >= 5:
            break
        if t not in seen_body and (t in sci_set or t in proper_set):
            body_tokens.append(t)
            seen_body.add(t)
    if len(body_tokens) < 3:
        for t in scored_terms:
            if len(body_tokens) >= 4:
                break
            if t not in seen_body:
                body_tokens.append(t)
                seen_body.add(t)
    if years and years[0] not in seen_body and len(body_tokens) < 5:
        body_tokens.append(years[0])
    body_q = " ".join(body_tokens[:5]).strip() or core_q

    # Build option_q for multiple-choice comparative search using CirrusSearch boolean OR
    option_q = ""
    if options:
        opt_freq: Counter = Counter()
        for o in options:
            cleaned_o = clean_latex(o["text"]).replace("-", " ")
            for t in set(tokenize(cleaned_o)):
                if t not in GENERIC_OPTION_WORDS and len(t) >= 3:
                    opt_freq[t] += 1
        distinctive = [t for t, c in opt_freq.most_common() if c <= max(1, len(options) // 2)][:4]
        anchor = [t.replace("-", " ") for t in core_tokens[:2]]
        if distinctive:
            or_clause = " OR ".join(distinctive)
            option_q = f"{' '.join(anchor)} ({or_clause})".strip()
        else:
            option_q = " ".join(anchor).strip()

    # Short entity_q (2-3 tokens) for Wikidata / Wiktionary / OpenLibrary / fallback
    entity_q = unicode_chars[0][:8] if unicode_chars else (quoted_phrases[0] if quoted_phrases else (proper_phrases[0] if proper_phrases else " ".join(core_tokens[:2])))
    if len(entity_q) > 56:
        entity_q = " ".join(entity_q.split()[:3])

    chem_cands = extract_chemical_candidates(stem) if domain == "chemistry" else []

    return {
        "stem_clean": stem,
        "core_q": core_q,
        "body_q": body_q,
        "option_q": option_q,
        "entity_q": entity_q,
        "proper_phrases": proper_phrases,
        "key_terms": scored_terms[:18],
        "proper_terms": sorted(proper_set),
        "sci_terms": sorted(sci_set),
        "years": years[:3],
        "chem_cands": chem_cands,
        "unicode_chars": unicode_chars[:4],
    }


def raw_line_starts_sent(text: str, tok: str) -> bool:
    idx = text.find(tok)
    if idx <= 0:
        return True
    prev = text[max(0, idx - 3):idx]
    return bool(re.search(r"[.!?\n]\s*$", prev))


class _KeepAlivePool:
    """Thread-local HTTPS keep-alive connections with clean reconnect on drop."""

    def __init__(self, max_per_host: int = 4) -> None:
        self._local = threading.local()
        self._sems: Dict[str, threading.Semaphore] = {}
        self._cooldown: Dict[str, float] = {}
        self._lock = threading.Lock()
        self._max_per_host = max_per_host

    def _sem(self, host: str) -> threading.Semaphore:
        with self._lock:
            s = self._sems.get(host)
            if s is None:
                lim = 2 if "openalex" in host or "ebi.ac.uk" in host else self._max_per_host
                s = threading.Semaphore(lim)
                self._sems[host] = s
            return s

    def is_cooling(self, host: str) -> bool:
        with self._lock:
            return time.time() < self._cooldown.get(host, 0.0)

    def _conns(self) -> Dict[str, http.client.HTTPSConnection]:
        c = getattr(self._local, "conns", None)
        if c is None:
            c = {}
            self._local.conns = c
        return c

    def get_json(self, host: str, path: str, timeout: float = 1.8) -> Tuple[int, Optional[object]]:
        if self.is_cooling(host):
            return 429, None
        sem = self._sem(host)
        with sem:
            if self.is_cooling(host):
                return 429, None
            conns = self._conns()
            for attempt in range(2):
                conn = conns.get(host)
                try:
                    if conn is None:
                        conn = http.client.HTTPSConnection(host, timeout=timeout)
                        conns[host] = conn
                    else:
                        conn.timeout = timeout
                        if conn.sock is not None:
                            conn.sock.settimeout(timeout)
                    conn.request(
                        "GET",
                        path,
                        headers={
                            "User-Agent": USER_AGENT,
                            "Accept": "application/json",
                            "Accept-Encoding": "gzip",
                            "Connection": "keep-alive",
                        },
                    )
                    resp = conn.getresponse()
                    raw = resp.read(220_000)
                    status = resp.status
                    enc = (resp.getheader("Content-Encoding") or "").lower()
                    if enc == "gzip" or raw[:2] == b"\x1f\x8b":
                        try:
                            raw = gzip.decompress(raw)
                        except Exception:
                            pass
                    if status == 429:
                        ra_raw = resp.getheader("Retry-After") or ""
                        try:
                            cool_s = min(90.0, max(5.0, float(ra_raw)))
                        except ValueError:
                            cool_s = 25.0
                        with self._lock:
                            self._cooldown[host] = time.time() + cool_s
                        return status, None
                    if status >= 500:
                        return status, None
                    if status != 200:
                        return status, None
                    return status, json.loads(raw.decode("utf-8", errors="ignore"))
                except Exception:
                    try:
                        if conn is not None:
                            conn.close()
                    except Exception:
                        pass
                    conns.pop(host, None)
                    if attempt == 1:
                        return 0, None
        return 0, None


def reconstruct_openalex_abstract(inv_idx: Optional[dict], max_chars: int = 1200) -> str:
    if not isinstance(inv_idx, dict) or not inv_idx:
        return ""
    pos_map: Dict[int, str] = {}
    max_pos = 0
    for word, positions in inv_idx.items():
        if not isinstance(positions, list):
            continue
        for p in positions:
            if isinstance(p, int) and 0 <= p < 400:
                pos_map[p] = str(word)
                if p > max_pos:
                    max_pos = p
    if not pos_map:
        return ""
    txt = " ".join(pos_map[i] for i in range(max_pos + 1) if i in pos_map)
    return re.sub(r"\s+", " ", txt).strip()[:max_chars]


def _strip_html(s: str) -> str:
    if not s:
        return ""
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


class FastOptionRAG:
    """Super-fast academic & reference Option-RAG engine (Trinity v3)."""

    def __init__(self, brain_db=None, max_per_host: int = 4) -> None:
        self.brain_db = brain_db
        self._pool = _KeepAlivePool(max_per_host=max_per_host)
        self._se_quota = 300
        self._se_lock = threading.Lock()
        self._mem_cache: Dict[str, Tuple[float, dict]] = {}
        self._cache_lock = threading.Lock()
        self._executor = concurrent.futures.ThreadPoolExecutor(max_workers=24, thread_name_prefix="optrag")

    # ---- Individual sanitized public JSON channels ----

    def _ch_wiki_extract(self, query: str, timeout: float = 1.6) -> List[dict]:
        if not query:
            return []
        qs = urlencode({
            "action": "query",
            "generator": "search",
            "gsrsearch": query,
            "gsrlimit": "4",
            "prop": "extracts|info",
            "exintro": "1",
            "explaintext": "1",
            "exchars": "2200",
            "inprop": "url",
            "format": "json",
        })
        st, data = self._pool.get_json("en.wikipedia.org", f"/w/api.php?{qs}", timeout=timeout)
        if st != 200 or not isinstance(data, dict):
            return []
        pages = ((data.get("query") or {}).get("pages") or {})
        out: List[dict] = []
        for p in sorted(pages.values(), key=lambda x: x.get("index", 99)):
            title = str(p.get("title") or "").strip()
            extract = str(p.get("extract") or "").strip()
            url = str(p.get("fullurl") or f"https://en.wikipedia.org/wiki/{quote(title.replace(' ', '_'))}")
            if not title or not extract or is_contaminated(extract, url) or is_contaminated(title, ""):
                continue
            out.append({
                "title": title,
                "url": url,
                "text": extract[:2200],
                "snippet": extract[:360],
                "source": "Encyclopedia",
                "weight": 1.45,
            })
        return out

    def _ch_wiki_mc_batch(self, options: Sequence[Dict[str, str]], timeout: float = 1.6) -> List[dict]:
        """Single-roundtrip batched MediaWiki definition lookup for all MC options."""
        if not options:
            return []
        title_to_label: Dict[str, str] = {}
        titles: List[str] = []
        seen_titles = set()
        for o in options:
            lbl = str(o.get("label") or "").upper()
            raw_txt = clean_latex(o.get("text") or "").strip(" .,;:")
            if not raw_txt or len(raw_txt) > 64 or len(raw_txt.split()) > 8:
                continue
            variants = [raw_txt]
            if "-" in raw_txt:
                variants.append(raw_txt.replace("-", "\u2013"))
            for v in variants:
                v_clean = v.replace("|", " ").strip()
                key = v_clean.lower()
                if not v_clean or key in seen_titles or len(titles) >= 20:
                    continue
                seen_titles.add(key)
                titles.append(v_clean)
                title_to_label[key] = lbl
        if not titles:
            return []
        qs = urlencode({
            "action": "query",
            "titles": "|".join(titles),
            "redirects": "1",
            "prop": "extracts|info",
            "exintro": "1",
            "explaintext": "1",
            "exchars": "850",
            "inprop": "url",
            "format": "json",
        })
        st, data = self._pool.get_json("en.wikipedia.org", f"/w/api.php?{qs}", timeout=timeout)
        if st != 200 or not isinstance(data, dict):
            return []
        qobj = data.get("query") or {}
        # Trace normalized & redirected titles back to the originating option label
        for n in (qobj.get("normalized") or []):
            src_k = str(n.get("from") or "").lower()
            dst_k = str(n.get("to") or "").lower()
            if src_k in title_to_label and dst_k not in title_to_label:
                title_to_label[dst_k] = title_to_label[src_k]
        for r in (qobj.get("redirects") or []):
            src_k = str(r.get("from") or "").lower()
            dst_k = str(r.get("to") or "").lower()
            if src_k in title_to_label and dst_k not in title_to_label:
                title_to_label[dst_k] = title_to_label[src_k]

        pages = qobj.get("pages") or {}
        out: List[dict] = []
        for pid, p in pages.items():
            if str(pid).startswith("-"):
                continue
            title = str(p.get("title") or "").strip()
            extract = str(p.get("extract") or "").strip()
            url = str(p.get("fullurl") or f"https://en.wikipedia.org/wiki/{quote(title.replace(' ', '_'))}")
            if not title or not extract or is_contaminated(extract, url) or is_contaminated(title, ""):
                continue
            opt_lbl = title_to_label.get(title.lower(), "")
            if not opt_lbl:
                # Try matching normalized en-dash <-> hyphen
                opt_lbl = title_to_label.get(title.lower().replace("\u2013", "-"), "")
            out.append({
                "title": title,
                "url": url,
                "text": extract[:850],
                "snippet": extract[:320],
                "source": "Encyclopedia",
                "option_label": opt_lbl,
                "weight": 1.65,
            })
        return out

    def _ch_inspirehep(self, query: str, timeout: float = 1.7) -> List[dict]:
        """High-signal Physics & Math literature API (no strict anonymous 429 wall)."""
        if not query:
            return []
        qs = urlencode({
            "q": query,
            "size": "3",
            "fields": "titles,abstracts,arxiv_eprints,earliest_date",
        })
        st, data = self._pool.get_json("inspirehep.net", f"/api/literature?{qs}", timeout=timeout)
        if st != 200 or not isinstance(data, dict):
            return []
        hits = ((data.get("hits") or {}).get("hits") or [])
        out: List[dict] = []
        for h in hits:
            meta = h.get("metadata") or {}
            titles_arr = meta.get("titles") or []
            title = str((titles_arr[0] or {}).get("title") or "").strip() if titles_arr else ""
            abs_arr = meta.get("abstracts") or []
            abstract = _strip_html(str((abs_arr[0] or {}).get("value") or "")) if abs_arr else ""
            eprints = meta.get("arxiv_eprints") or []
            aid = str((eprints[0] or {}).get("value") or "").strip() if eprints else ""
            url = f"https://arxiv.org/abs/{aid}" if aid else f"https://inspirehep.net/literature/{h.get('id', '')}"
            yr = str(meta.get("earliest_date") or "")[:4]
            if not title or is_contaminated(title + " " + abstract, url):
                continue
            txt = f"{title} ({yr}). {abstract[:950]}".strip()
            out.append({
                "title": f"{title} ({yr})" if yr else title,
                "url": url,
                "text": txt[:1250],
                "snippet": (abstract or title)[:360],
                "source": "Physics & Math Papers",
                "weight": 1.60,
            })
        return out

    def _ch_wiki_body(self, query: str, timeout: float = 1.5) -> List[dict]:
        if not query:
            return []
        qs = urlencode({
            "action": "query",
            "list": "search",
            "srsearch": query,
            "srlimit": "6",
            "srprop": "snippet|sectiontitle",
            "format": "json",
        })
        st, data = self._pool.get_json("en.wikipedia.org", f"/w/api.php?{qs}", timeout=timeout)
        if st != 200 or not isinstance(data, dict):
            return []
        hits = ((data.get("query") or {}).get("search") or [])
        out: List[dict] = []
        for h in hits:
            title = str(h.get("title") or "").strip()
            snip = _strip_html(str(h.get("snippet") or ""))
            sec = str(h.get("sectiontitle") or "").strip()
            url = f"https://en.wikipedia.org/wiki/{quote(title.replace(' ', '_'))}"
            if not title or not snip or is_contaminated(snip, url) or is_contaminated(title, ""):
                continue
            label = f"{title} — {sec}" if sec else title
            out.append({
                "title": label,
                "url": url,
                "text": snip,
                "snippet": snip,
                "source": "Encyclopedia",
                "weight": 1.35,
            })
        return out

    def _ch_wikidata(self, query: str, timeout: float = 1.4) -> List[dict]:
        if not query:
            return []
        qs = urlencode({
            "action": "wbsearchentities",
            "search": query,
            "language": "en",
            "limit": "4",
            "format": "json",
        })
        st, data = self._pool.get_json("www.wikidata.org", f"/w/api.php?{qs}", timeout=timeout)
        if st != 200 or not isinstance(data, dict):
            return []
        out: List[dict] = []
        for item in (data.get("search") or []):
            label = str(item.get("label") or "").strip()
            desc = str(item.get("description") or "").strip()
            url = str(item.get("concepturi") or item.get("url") or "").strip()
            if url.startswith("//"):
                url = "https:" + url
            if not label or not desc or is_contaminated(desc, url):
                continue
            txt = f"{label}: {desc}"
            out.append({
                "title": label,
                "url": url,
                "text": txt,
                "snippet": txt,
                "source": "Entity Facts",
                "weight": 1.15,
            })
        return out

    def _ch_openalex(self, query: str, timeout: float = 1.8) -> List[dict]:
        if not query:
            return []
        qs = urlencode({
            "search": query,
            "per-page": "5",
            "select": "id,doi,title,publication_year,cited_by_count,abstract_inverted_index",
            "mailto": "research@theaicollective.art",
        })
        st, data = self._pool.get_json("api.openalex.org", f"/works?{qs}", timeout=timeout)
        if st != 200 or not isinstance(data, dict):
            return []
        out: List[dict] = []
        for w in (data.get("results") or []):
            title = str(w.get("title") or "").strip()
            if not title:
                continue
            abstract = reconstruct_openalex_abstract(w.get("abstract_inverted_index"), max_chars=1100)
            url = str(w.get("doi") or w.get("id") or "").strip()
            if is_contaminated(title + " " + abstract, url):
                continue
            yr = w.get("publication_year") or ""
            cites = w.get("cited_by_count") or 0
            txt = f"{title} ({yr}, cited {cites}). {abstract}".strip()
            out.append({
                "title": f"{title} ({yr})" if yr else title,
                "url": url,
                "text": txt[:1300],
                "snippet": (abstract or txt)[:360],
                "source": "Research Abstracts",
                "weight": 1.55,
            })
        return out

    def _ch_europepmc(self, query: str, timeout: float = 1.8) -> List[dict]:
        if not query:
            return []
        qs = urlencode({
            "query": query,
            "format": "json",
            "resultType": "core",
            "pageSize": "4",
        })
        st, data = self._pool.get_json("www.ebi.ac.uk", f"/europepmc/webservices/rest/search?{qs}", timeout=timeout)
        if st != 200 or not isinstance(data, dict):
            return []
        rows = (((data.get("resultList") or {}).get("result")) or [])
        out: List[dict] = []
        for r in rows:
            title = _strip_html(str(r.get("title") or ""))
            abstract = _strip_html(str(r.get("abstractText") or ""))
            doi = str(r.get("doi") or "").strip()
            pmid = str(r.get("pmid") or "").strip()
            url = f"https://doi.org/{doi}" if doi else (f"https://europepmc.org/article/MED/{pmid}" if pmid else "https://europepmc.org")
            if not title or is_contaminated(title + " " + abstract, url):
                continue
            yr = r.get("pubYear") or ""
            txt = f"{title} ({yr}). {abstract[:1000]}".strip()
            out.append({
                "title": f"{title} ({yr})" if yr else title,
                "url": url,
                "text": txt[:1300],
                "snippet": (abstract or title)[:360],
                "source": "Life Sciences",
                "weight": 1.60,
            })
        return out

    def _ch_pubchem(self, compound: str, timeout: float = 1.4) -> List[dict]:
        if not compound:
            return []
        path = f"/rest/pug/compound/name/{quote(compound)}/property/MolecularFormula,MolecularWeight,IUPACName/JSON"
        st, data = self._pool.get_json("pubchem.ncbi.nlm.nih.gov", path, timeout=timeout)
        if st != 200 or not isinstance(data, dict):
            return []
        props = (((data.get("PropertyTable") or {}).get("Properties")) or [])
        out: List[dict] = []
        for p in props[:2]:
            cid = p.get("CID")
            formula = p.get("MolecularFormula") or ""
            mw = p.get("MolecularWeight") or ""
            iupac = p.get("IUPACName") or ""
            txt = f"{compound}: formula {formula}, molecular weight {mw} g/mol, IUPAC {iupac}."
            url = f"https://pubchem.ncbi.nlm.nih.gov/compound/{cid}" if cid else "https://pubchem.ncbi.nlm.nih.gov"
            out.append({
                "title": f"{compound} ({formula})",
                "url": url,
                "text": txt,
                "snippet": txt,
                "source": "Chem Index",
                "weight": 1.75,
            })
        return out

    def _ch_wikibooks(self, query: str, timeout: float = 1.4) -> List[dict]:
        if not query:
            return []
        qs = urlencode({
            "action": "query",
            "list": "search",
            "srsearch": query,
            "srlimit": "3",
            "format": "json",
        })
        st, data = self._pool.get_json("en.wikibooks.org", f"/w/api.php?{qs}", timeout=timeout)
        if st != 200 or not isinstance(data, dict):
            return []
        out: List[dict] = []
        for h in ((data.get("query") or {}).get("search") or []):
            title = str(h.get("title") or "").strip()
            snip = _strip_html(str(h.get("snippet") or ""))
            url = f"https://en.wikibooks.org/wiki/{quote(title.replace(' ', '_'))}"
            if not title or not snip or is_contaminated(snip, url):
                continue
            out.append({
                "title": title,
                "url": url,
                "text": snip,
                "snippet": snip,
                "source": "Reference Texts",
                "weight": 1.15,
            })
        return out

    def _ch_wiktionary(self, query: str, timeout: float = 1.3) -> List[dict]:
        if not query:
            return []
        qs = urlencode({
            "action": "query",
            "generator": "search",
            "gsrsearch": query,
            "gsrlimit": "3",
            "prop": "extracts",
            "exchars": "700",
            "explaintext": "1",
            "format": "json",
        })
        st, data = self._pool.get_json("en.wiktionary.org", f"/w/api.php?{qs}", timeout=timeout)
        if st != 200 or not isinstance(data, dict):
            return []
        pages = ((data.get("query") or {}).get("pages") or {})
        out: List[dict] = []
        for p in sorted(pages.values(), key=lambda x: x.get("index", 99)):
            title = str(p.get("title") or "").strip()
            ext = re.sub(r"\s+", " ", str(p.get("extract") or "")).strip()
            url = f"https://en.wiktionary.org/wiki/{quote(title.replace(' ', '_'))}"
            if not title or not ext or is_contaminated(ext, url):
                continue
            out.append({
                "title": title,
                "url": url,
                "text": ext[:700],
                "snippet": ext[:300],
                "source": "Lexicon",
                "weight": 1.1,
            })
        return out

    def _ch_openlib(self, query: str, timeout: float = 1.5) -> List[dict]:
        if not query:
            return []
        qs = urlencode({"q": query, "limit": "3", "fields": "key,title,author_name,first_publish_year,subject"})
        st, data = self._pool.get_json("openlibrary.org", f"/search.json?{qs}", timeout=timeout)
        if st != 200 or not isinstance(data, dict):
            return []
        out: List[dict] = []
        for d in (data.get("docs") or []):
            title = str(d.get("title") or "").strip()
            authors = ", ".join((d.get("author_name") or [])[:3])
            yr = d.get("first_publish_year") or ""
            subjs = ", ".join((d.get("subject") or [])[:5])
            key = str(d.get("key") or "")
            url = f"https://openlibrary.org{key}" if key.startswith("/") else "https://openlibrary.org"
            if not title or is_contaminated(title, url):
                continue
            txt = f"{title} by {authors} ({yr}). {subjs}".strip()
            out.append({
                "title": title,
                "url": url,
                "text": txt,
                "snippet": txt[:300],
                "source": "Open Books",
                "weight": 1.05,
            })
        return out

    def _ch_stackexchange(self, query: str, site: str, timeout: float = 1.5) -> List[dict]:
        if not query:
            return []
        with self._se_lock:
            if self._se_quota <= 35:
                return []
        qs = urlencode({
            "order": "desc",
            "sort": "relevance",
            "site": site,
            "q": query,
            "pagesize": "4",
        })
        st, data = self._pool.get_json("api.stackexchange.com", f"/2.3/search/excerpts?{qs}", timeout=timeout)
        if st != 200 or not isinstance(data, dict):
            return []
        qr = data.get("quota_remaining")
        if isinstance(qr, int):
            with self._se_lock:
                self._se_quota = qr
        out: List[dict] = []
        for it in (data.get("items") or []):
            title = _strip_html(str(it.get("title") or ""))
            body = _strip_html(str(it.get("excerpt") or ""))
            qid = it.get("question_id")
            url = f"https://{site}.stackexchange.com/q/{qid}" if qid else f"https://{site}.stackexchange.com"
            if not title or is_contaminated(title + " " + body, url):
                continue
            out.append({
                "title": title,
                "url": url,
                "text": f"{title}. {body[:800]}".strip(),
                "snippet": body[:340],
                "source": "Expert Q&A",
                "weight": 1.55,
            })
        return out

    # ---- Passage splitting, BM25 reranking & Option Synthesis ----

    def rerank_passages(self, docs: Sequence[dict], qinfo: dict, options: Sequence[Dict[str, str]], max_passages: int = 8) -> List[dict]:
        q_tokens = set(qinfo.get("key_terms") or [])
        proper_set = set(qinfo.get("proper_terms") or [])
        sci_set = set(qinfo.get("sci_terms") or [])
        years = set(qinfo.get("years") or [])
        opt_tokens = set()
        for o in options:
            for t in tokenize(clean_latex(o["text"])):
                if t not in GENERIC_OPTION_WORDS:
                    opt_tokens.add(t)

        # Build passage pool (split extracts/abstracts into 1-2 sentence chunks <= 320 chars)
        chunks: List[dict] = []
        seen_norm = set()
        for d in docs:
            url = str(d.get("url") or "")
            title = str(d.get("title") or "")
            text = str(d.get("text") or d.get("snippet") or "")
            if not text or is_contaminated(title + " " + text, url):
                continue
            sents = [s.strip() for s in SENT_SPLIT_RE.split(text) if len(s.strip()) >= 24]
            if not sents:
                sents = [text[:320]]
            windows: List[str] = []
            i = 0
            while i < len(sents):
                w = sents[i]
                if i + 1 < len(sents) and len(w) + len(sents[i + 1]) <= 310:
                    w = f"{w} {sents[i + 1]}"
                    i += 2
                else:
                    i += 1
                windows.append(w[:340])
            for w in windows[:6]:
                key = re.sub(r"[^a-z0-9]+", "", w.lower())[:90]
                if not key or key in seen_norm:
                    continue
                seen_norm.add(key)
                chunks.append({
                    "title": title,
                    "url": url,
                    "source": str(d.get("source") or "Web"),
                    "option_label": str(d.get("option_label") or ""),
                    "weight": float(d.get("weight") or 1.0),
                    "text": w,
                    "toks": tokenize(w),
                    "title_toks": set(tokenize(title)),
                })

        if not chunks:
            return []

        n_docs = len(chunks)
        df: Counter = Counter()
        for c in chunks:
            for t in set(c["toks"]) | c["title_toks"]:
                df[t] += 1
        avg_len = max(1.0, sum(len(c["toks"]) for c in chunks) / n_docs)

        scored: List[dict] = []
        for c in chunks:
            tf = Counter(c["toks"])
            dl = max(1, len(c["toks"]))
            bm25 = 0.0
            matched_q = 0
            matched_proper = 0
            matched_sci = 0
            for t in q_tokens:
                f = tf.get(t, 0) + (1 if t in c["title_toks"] else 0)
                if f <= 0:
                    continue
                matched_q += 1
                if t in proper_set:
                    matched_proper += 1
                if t in sci_set:
                    matched_sci += 1
                idf = math.log((n_docs - df[t] + 0.5) / (df[t] + 0.5) + 1.0)
                bm25 += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * dl / avg_len))
            # Bonus for exact proper phrase substring match
            txt_low = c["text"].lower()
            title_low = c["title"].lower()
            phrase_bonus = 0.0
            for ph in qinfo.get("proper_phrases") or []:
                pl = ph.lower()
                if pl in txt_low or pl in title_low:
                    phrase_bonus += 2.2
            year_bonus = 0.8 if any(y in c["text"] for y in years) else 0.0
            opt_hits = sum(1 for t in opt_tokens if t in tf)
            opt_bonus = min(opt_hits * 0.45, 2.0) if opt_tokens else 0.0
            score = (bm25 + phrase_bonus + year_bonus + opt_bonus + matched_proper * 0.55 + matched_sci * 0.35) * c["weight"]
            scored.append({
                "title": c["title"],
                "url": c["url"],
                "source": c["source"],
                "option_label": c.get("option_label", ""),
                "text": c["text"],
                "score": round(score, 3),
                "matched_q": matched_q,
                "matched_proper": matched_proper,
                "tok_set": set(c["toks"]),
            })

        scored.sort(key=lambda x: -x["score"])
        # MMR diversity dedupe (avoid repeating near-identical sentences or >2 from same URL)
        selected: List[dict] = []
        url_cnt: Counter = Counter()
        for item in scored:
            if url_cnt[item["url"]] >= 2:
                continue
            if any(self._jaccard(item["tok_set"], s["tok_set"]) > 0.62 for s in selected):
                continue
            url_cnt[item["url"]] += 1
            selected.append(item)
            if len(selected) >= max_passages:
                break

        for s in selected:
            s.pop("tok_set", None)
        return selected

    @staticmethod
    def _jaccard(a: set, b: set) -> float:
        if not a or not b:
            return 0.0
        inter = len(a & b)
        return inter / max(1, len(a | b))

    def _synthesize_mc_options(self, options: Sequence[Dict[str, str]], passages: Sequence[dict], qinfo: dict, option_docs: Optional[Sequence[dict]] = None) -> List[dict]:
        q_anchor = set((qinfo.get("proper_terms") or []) + (qinfo.get("key_terms") or [])[:12])
        q_proper = set(qinfo.get("proper_terms") or [])
        q_phrases = [ph.lower() for ph in (qinfo.get("proper_phrases") or [])]
        q_years = set(qinfo.get("years") or [])
        q_stem_toks = set(tokenize(qinfo.get("stem_clean") or ""))
        opt_def_by_label: Dict[str, List[dict]] = defaultdict(list)
        for d in (option_docs or []):
            ol = str(d.get("option_label") or "").upper()
            if ol:
                opt_def_by_label[ol].append(d)

        opt_tok_lists = [tokenize(clean_latex(o["text"])) for o in options]
        # Compute IDF across the options themselves so shared filler words get down-weighted
        opt_df: Counter = Counter()
        for tl in opt_tok_lists:
            for t in set(tl):
                if t not in GENERIC_OPTION_WORDS:
                    opt_df[t] += 1
        n_opts = max(1, len(options))

        ranked: List[dict] = []
        for idx, o in enumerate(options):
            lbl = str(o["label"]).upper()
            clean_o = clean_latex(o["text"])
            o_low = clean_o.lower()
            o_nums = set(re.findall(r"\d+(?:\.\d+)?", clean_o))
            toks = [t for t in set(opt_tok_lists[idx]) if t not in GENERIC_OPTION_WORDS]
            # Distinctiveness weight across choices
            tok_weights = {t: math.log(1.0 + n_opts / (opt_df[t] + 0.5)) for t in toks}
            max_tw = max(0.5, sum(tok_weights.values()))

            total_sc = 0.0
            best_ev = ""
            best_p_sc = 0.0
            sources = set()

            # A. Option-definition reverse matching: does THIS option's own encyclopedia entry describe the question?
            for od in opt_def_by_label.get(lbl, []):
                def_txt = str(od.get("text") or "")
                def_low = def_txt.lower()
                def_toks = set(tokenize(def_txt))
                overlap_anchor = q_anchor & def_toks
                overlap_stem = q_stem_toks & def_toks
                overlap_proper = q_proper & def_toks
                phrase_hits = sum(1 for ph in q_phrases if ph in def_low)
                yr_hits = sum(1 for y in q_years if y in def_txt)
                # Penalize options whose definition explicitly says a DIFFERENT dimension/object
                opt_toks_self = set(toks)
                overlap_non_self = overlap_stem - opt_toks_self
                if overlap_non_self or phrase_hits or yr_hits:
                    rev_sc = (
                        len((overlap_anchor - opt_toks_self)) * 2.1
                        + len(overlap_non_self) * 0.85
                        + len(overlap_proper - opt_toks_self) * 1.4
                        + phrase_hits * 3.5
                        + yr_hits * 2.0
                    )
                    total_sc += rev_sc
                    sources.add(str(od.get("source") or "Encyclopedia"))
                    if rev_sc > best_p_sc:
                        best_p_sc = rev_sc
                        best_ev = def_txt[:200]

            # B. Forward passage matching: do question-retrieved passages mention THIS option?
            for p in passages:
                p_low = p["text"].lower()
                t_low = p["title"].lower()
                p_toks = set(tokenize(p["text"] + " " + p["title"]))
                # Skip self-definition passages already scored above to avoid double-counting
                if str(p.get("option_label") or "").upper() == lbl and lbl:
                    continue
                q_rel = len(q_anchor & p_toks)
                q_mult = 0.5 + min(q_rel, 5) * 0.25

                p_sc = 0.0
                if len(clean_o) >= 4 and len(clean_o) <= 80 and o_low in p_low:
                    p_sc += 4.6
                elif len(clean_o) >= 4 and o_low in t_low:
                    p_sc += 3.2
                else:
                    # Exclude words shared across >half of options (like "invariant") from diluting match
                    dist_toks = [t for t in toks if opt_df[t] <= max(1, n_opts // 2)] or toks
                    dist_w = {t: tok_weights[t] for t in dist_toks}
                    max_dw = max(0.5, sum(dist_w.values()))
                    hit_w = sum(dist_w[t] for t in dist_toks if t in p_toks)
                    if hit_w > 0:
                        cov = hit_w / max_dw
                        p_sc += cov * 4.2 + min(hit_w, 3.0) * 0.4
                if o_nums:
                    p_nums = set(re.findall(r"\d+(?:\.\d+)?", p["text"]))
                    num_hits = len(o_nums & p_nums)
                    if num_hits > 0:
                        p_sc += min(num_hits * 1.4, 2.8)
                if p_sc > 0:
                    if ("increase" in o_low and "decrease" in p_low) or ("decrease" in o_low and "increase" in p_low):
                        p_sc *= 0.45
                    if re.search(r"\b(?:not|never|incorrect|false|unlike|contrary to)\b", p_low):
                        if len(clean_o) >= 4 and re.search(rf"\b(?:not|never|unlike)\s+(?:a|an|the)?\s*{re.escape(o_low[:20])}", p_low):
                            p_sc *= 0.2

                contrib = p_sc * q_mult * (0.5 + min(p["score"], 8.0) / 10.0)
                if contrib > 0.2:
                    total_sc += contrib
                    sources.add(p["source"])
                    if contrib > best_p_sc:
                        best_p_sc = contrib
                        best_ev = p["text"][:200]

            ranked.append({
                "label": o["label"],
                "text": o["text"][:160],
                "score": round(total_sc, 3),
                "sources": sorted(sources),
                "evidence": best_ev,
            })

        ranked.sort(key=lambda x: -x["score"])
        top_sc = ranked[0]["score"] if ranked else 0.0
        second_sc = ranked[1]["score"] if len(ranked) > 1 else 0.0
        for r in ranked:
            if top_sc >= 3.2 and r["score"] == top_sc and top_sc >= second_sc * 1.35:
                r["confidence"] = "high"
            elif r["score"] >= 1.5:
                r["confidence"] = "medium"
            else:
                r["confidence"] = "low"
        return ranked

    def _synthesize_short_candidates(self, passages: Sequence[dict], qinfo: dict, expected_type: str) -> List[dict]:
        q_low_toks = set(qinfo.get("key_terms") or [])
        cands: Dict[str, dict] = {}

        def _add(raw_val: str, weight: float, src: str, ev: str) -> None:
            val = re.sub(r"\s+", " ", raw_val).strip(" ,.;:()[]{}\"'`")
            if len(val) < 1 or len(val) > 64:
                return
            low = val.lower()
            if low in STOPWORDS or low in ("this", "that", "these", "those", "here", "there", "table", "figure", "section", "paper", "study", "model", "method", "result", "results", "equation", "theorem", "lemma", "chapter", "university", "press", "journal", "however", "therefore", "although", "because", "while", "where", "which"):
                return
            if re.match(r"^(?:the|a|an)\s+", low) and len(val.split()) <= 2:
                return
            # Filter out publication years unless date_year is actually expected
            if expected_type != "date_year" and re.fullmatch(r"19\d\d|20[0-2]\d", val):
                return
            val_toks = set(tokenize(val))
            if val_toks and val_toks.issubset(q_low_toks) and expected_type not in ("numeric", "date_year"):
                return
            rec = cands.get(low)
            if rec is None:
                cands[low] = {"text": val, "score": 0.0, "sources": set(), "evidence": ev[:180], "hits": 0}
                rec = cands[low]
            rec["score"] += weight
            rec["hits"] += 1
            rec["sources"].add(src)

        for p in passages[:8]:
            txt = p["text"]
            src = p["source"]
            p_boost = 0.6 + min(p["score"], 8.0) / 8.0
            if expected_type == "date_year":
                for y in YEAR_RE.findall(txt):
                    _add(y, 2.2 * p_boost, src, txt)
            if expected_type in ("numeric", "formula"):
                # Strip citation years like (2021) or (1999) before pulling numeric answers
                txt_no_yr = re.sub(r"\(\s*(?:18|19|20)\d\d[a-z]?\s*\)|,\s*(?:18|19|20)\d\d\b|\bcited\s+\d+\b", " ", txt, flags=re.I)
                for m in re.finditer(r"(?<![A-Za-z0-9_])[-+]?\d+(?:\.\d+)?(?:\s*(?:/\s*\d+|%|°|e[-+]?\d+|cm|mm|nm|km|kg|eV|MeV|GeV|mol|K|Hz|MHz|GHz|J|W|V|Pa|atm))?(?![A-Za-z0-9_])", txt_no_yr):
                    v = m.group(0).strip()
                    _add(v, 1.45 * p_boost, src, txt)
            if expected_type in ("person", "entity_term", "short_fact", "formula"):
                for ph in extract_proper_phrases(txt):
                    _add(ph, 1.55 * p_boost, src, txt)
                for m in re.finditer(r'"([^"]{2,48})"|\(([A-Z][A-Za-z0-9-]{2,24})\)', txt):
                    _add(m.group(1) or m.group(2), 1.35 * p_boost, src, txt)
                m_def = re.search(r"\b(?:is|are|was|equals?|=|called|known as|named)\s+(?:the\s+|a\s+|an\s+)?([A-Za-z0-9][A-Za-z0-9' -]{2,36})(?:[.,;:]|\s+(?:in|of|which|that|who|where))", txt)
                if m_def:
                    _add(m_def.group(1), 1.25 * p_boost, src, txt)
            for m in re.finditer(r"\b([A-Z][a-z]?\d*(?:[A-Z][a-z]?\d+)+|[A-Z]{2,}[0-9]+|[a-z]+-[a-z0-9]+(?:-[a-z0-9]+)?)\b", txt):
                _add(m.group(1), 1.0 * p_boost, src, txt)

        ranked = sorted(
            cands.values(),
            key=lambda r: -(r["score"] + len(r["sources"]) * 0.9),
        )[:5]
        out: List[dict] = []
        for idx, r in enumerate(ranked):
            conf = "high" if (r["score"] >= 3.8 and len(r["sources"]) >= 2) else ("medium" if r["score"] >= 2.0 else "low")
            out.append({
                "label": f"C{idx + 1}",
                "text": r["text"],
                "score": round(r["score"], 3),
                "sources": sorted(r["sources"]),
                "evidence": r["evidence"],
                "confidence": conf,
            })
        return out

    # ---- Main entry point ----

    def search(
        self,
        question: str,
        options: Optional[Sequence] = None,
        allow_se: bool = False,
        max_chars: int = 1750,
        soft_deadline_s: float = 1.25,
        hard_deadline_s: float = 2.3,
        use_cache: bool = True,
    ) -> dict:
        t0 = time.perf_counter()
        raw_q = str(question or "").strip()
        if not raw_q:
            return {"ok": False, "error": "Empty question", "passages": [], "candidate_options": [], "evidence_confidence": "low", "latency_ms": 0}

        stem_raw, parsed_opts = extract_mc_options(raw_q, options)
        domain = classify_domain(raw_q)
        expected_type = detect_expected_type(stem_raw, parsed_opts)
        qinfo = decompose_query(stem_raw, parsed_opts, domain)

        cache_key = f"v3:{domain}:{allow_se}:{qinfo['core_q'].lower()}|{len(parsed_opts)}"
        if use_cache:
            with self._cache_lock:
                hit = self._mem_cache.get(cache_key)
                if hit and (time.time() - hit[0] < 900):
                    cached = dict(hit[1])
                    cached["cached"] = True
                    cached["latency_ms"] = round((time.perf_counter() - t0) * 1000.0, 1)
                    return cached

        core_q = str(qinfo["core_q"] or "")
        body_q = str(qinfo["body_q"] or core_q)
        option_q = str(qinfo["option_q"] or "")
        entity_q = str(qinfo["entity_q"] or core_q)

        # Build domain-routed parallel channel tasks
        tasks: List[Tuple[str, object]] = [
            ("wiki_extract", lambda: self._ch_wiki_extract(core_q)),
            ("wiki_body", lambda: self._ch_wiki_body(option_q or body_q)),
            ("wikidata", lambda: self._ch_wikidata(entity_q)),
            ("openalex", lambda: self._ch_openalex(core_q)),
        ]
        if parsed_opts:
            tasks.append(("wiki_mc_batch", lambda: self._ch_wiki_mc_batch(parsed_opts)))
        if domain in ("math", "physics"):
            tasks.append(("inspirehep", lambda: self._ch_inspirehep(core_q)))
        # Europe PMC covers ALL sciences/bio/chem fast and has generous anonymous throughput
        if domain in ("biology_medicine", "chemistry", "physics", "cs_ai") or self._pool.is_cooling("api.openalex.org"):
            tasks.append(("europepmc", lambda: self._ch_europepmc(body_q or core_q)))
        if domain == "chemistry" and qinfo["chem_cands"]:
            chem_name = qinfo["chem_cands"][0]
            tasks.append(("pubchem", lambda cn=chem_name: self._ch_pubchem(cn)))
        if domain in ("math", "physics", "cs_ai", "chemistry"):
            tasks.append(("wikibooks", lambda: self._ch_wikibooks(entity_q)))
        if domain == "humanities_history" or domain == "general":
            tasks.append(("wiktionary", lambda: self._ch_wiktionary(entity_q)))
            tasks.append(("openlib", lambda: self._ch_openlib(entity_q)))
        if allow_se:
            se_site = SE_SITE_BY_DOMAIN.get(domain, "math")
            tasks.append(("stackexchange", lambda s=se_site: self._ch_stackexchange(core_q, s)))

        docs: List[dict] = []
        channel_stats: List[dict] = []
        futs = {self._executor.submit(fn): name for name, fn in tasks}
        deadline_soft = t0 + soft_deadline_s
        deadline_hard = t0 + hard_deadline_s
        pending = set(futs.keys())
        done_ok_channels = 0

        while pending:
            now = time.perf_counter()
            if now >= deadline_hard:
                break
            if now >= deadline_soft and done_ok_channels >= 2 and len(docs) >= 4:
                break
            wait_s = min(0.2, max(0.02, deadline_hard - now))
            finished, pending = concurrent.futures.wait(pending, timeout=wait_s, return_when=concurrent.futures.FIRST_COMPLETED)
            for f in finished:
                cname = futs[f]
                try:
                    rows = f.result() or []
                    if rows:
                        done_ok_channels += 1
                        docs.extend(rows)
                    channel_stats.append({"name": cname, "ok": True, "count": len(rows)})
                except Exception as exc:
                    channel_stats.append({"name": cname, "ok": False, "count": 0, "error": str(exc)[:60]})

        # Multi-stage fallback if core_q yielded < 2 docs (handles coined terms & rare proper names)
        if len(docs) < 2:
            fb_queries = []
            if entity_q and entity_q.lower() != core_q.lower():
                fb_queries.append(entity_q)
            if body_q and body_q.lower() not in (core_q.lower(), entity_q.lower()):
                fb_queries.append(body_q)
            std_terms = [t for t in (qinfo.get("key_terms") or []) if t.isalpha() and len(t) >= 5]
            if len(std_terms) >= 2:
                alt = f"{std_terms[0]} {std_terms[1]}"
                if alt.lower() != core_q.lower():
                    fb_queries.append(alt)
            if len(std_terms) >= 3:
                alt2 = f"{std_terms[1]} {std_terms[2]}"
                if alt2.lower() not in {x.lower() for x in fb_queries}:
                    fb_queries.append(alt2)
            for fq in fb_queries[:3]:
                if len(docs) >= 3 or (time.perf_counter() - t0) > hard_deadline_s:
                    break
                try:
                    fb = self._ch_wiki_extract(fq, timeout=0.95)
                    if fb:
                        docs.extend(fb)
                        channel_stats.append({"name": "wiki_fallback", "ok": True, "count": len(fb)})
                        break
                except Exception:
                    pass

        # Double-check anti-contamination gate
        clean_docs = [d for d in docs if not is_contaminated(str(d.get("title", "")) + " " + str(d.get("text", "")), str(d.get("url", "")))]
        option_docs = [d for d in clean_docs if d.get("option_label")]

        passages = self.rerank_passages(clean_docs, qinfo, parsed_opts, max_passages=8)
        if parsed_opts:
            candidates = self._synthesize_mc_options(parsed_opts, passages, qinfo, option_docs=option_docs)
        else:
            candidates = self._synthesize_short_candidates(passages, qinfo, expected_type)

        top_p_score = passages[0]["score"] if passages else 0.0
        top_c_score = candidates[0]["score"] if candidates else 0.0
        if top_p_score >= 6.0 and (not parsed_opts or top_c_score >= 3.2):
            ev_conf = "high"
        elif top_p_score >= 3.0 and len(passages) >= 2:
            ev_conf = "medium"
        else:
            ev_conf = "low"

        # Optional SQLite brain persistence (best-effort, non-blocking)
        if self.brain_db is not None and clean_docs:
            try:
                cache_items = [
                    {
                        "title": d["title"],
                        "url": d["url"],
                        "snippet": d.get("snippet") or d.get("text", "")[:260],
                        "source": d.get("source", "Web"),
                    }
                    for d in clean_docs[:8]
                ]
                self.brain_db.upsert_web_cache(cache_items, default_ttl_s=86400)
            except Exception:
                pass

        res = {
            "ok": True,
            "domain": domain,
            "expected_type": expected_type,
            "is_mc": bool(parsed_opts),
            "queries": {
                "core": core_q,
                "body": body_q,
                "option": option_q,
                "entity": entity_q,
            },
            "options_parsed": parsed_opts,
            "candidate_options": candidates,
            "passages": passages,
            "channels": channel_stats,
            "doc_count": len(clean_docs),
            "evidence_confidence": ev_conf,
            "contamination_blocked": len(docs) - len(clean_docs),
            "cached": False,
            "latency_ms": round((time.perf_counter() - t0) * 1000.0, 1),
        }
        res["prompt_pack"] = self.format_prompt_pack(res, max_chars=max_chars)

        if use_cache and clean_docs:
            with self._cache_lock:
                if len(self._mem_cache) > 512:
                    oldest = min(self._mem_cache.items(), key=lambda kv: kv[1][0])[0]
                    self._mem_cache.pop(oldest, None)
                self._mem_cache[cache_key] = (time.time(), res)
        return res

    @staticmethod
    def format_prompt_pack(res: dict, max_chars: int = 1750) -> str:
        ev_conf = res.get("evidence_confidence") or "low"
        passages = res.get("passages") or []
        cands = res.get("candidate_options") or []
        lines: List[str] = [f"[Option-RAG Grounded Options & Evidence | confidence={ev_conf} | domain={res.get('domain', 'general')}]"]
        if ev_conf == "low" or not passages:
            lines.append("Note: Web evidence is weak or tangential — solve from first principles rather than forcing a match.")
            return "\n".join(lines)

        if cands:
            lines.append("Ranked Candidate Options (verify before selecting):")
            for c in cands[:5]:
                srcs = ", ".join(c.get("sources") or []) or "Web"
                ev = (c.get("evidence") or "")[:120]
                ev_str = f' — "{ev}"' if ev else ""
                lines.append(f"- {c['label']}: {c['text']} [score={c['score']}, conf={c['confidence']}, src={srcs}]{ev_str}")

        lines.append("Top Grounded Evidence:")
        for idx, p in enumerate(passages[:5], start=1):
            lines.append(f"[{idx}] ({p['source']} · {p['title'][:48]}): {p['text'][:240]}")

        pack = "\n".join(lines)
        if len(pack) > max_chars:
            pack = pack[:max_chars - 3].rstrip() + "..."
        return pack


def query_local_roadmap_kb(query: str, top_k: int = 4, db_path: Optional[str] = None) -> List[dict]:
    """Sub-5ms read-only local SQLite FTS5 developer-roadmap lookup (honest [] if absent)."""
    import os
    import sqlite3

    env_p = os.environ.get("FEQ_ROADMAP_KB_PATH", "").strip()
    path = Path(db_path) if db_path else (Path(env_p) if env_p else (Path.home() / ".cache" / "feq_roadmap_kb" / "roadmap_kb.sqlite"))
    if not path.exists():
        return []
    toks = [t for t in re.split(r"[^a-zA-Z0-9]+", (query or "").strip()) if len(t) >= 2]
    if not toks:
        return []
    fts_q = " OR ".join(f'"{t}"' for t in toks[:10])
    uri = f"file:{path.resolve().as_posix()}?mode=ro"
    conn = sqlite3.connect(uri, uri=True)
    try:
        rows = conn.execute(
            "SELECT t.roadmap, t.topic_slug, t.title, t.summary, t.resources_json, "
            "bm25(topics_fts, 1.5, 2.0, 3.0, 1.5, 1.0) AS score "
            "FROM topics_fts JOIN topics t ON topics_fts.rowid = t.id "
            "WHERE topics_fts MATCH ? ORDER BY score LIMIT ?",
            (fts_q, int(top_k)),
        ).fetchall()
    except sqlite3.Error:
        return []
    finally:
        conn.close()
    out: List[dict] = []
    for rm, slug, title, summary, res_json, bm in rows:
        res_list = json.loads(res_json) if res_json else []
        top_url = res_list[0]["url"] if res_list else f"https://roadmap.sh/{rm}"
        out.append({
            "title": f"[{rm}] {title}",
            "url": top_url,
            "text": summary[:600],
            "snippet": summary[:320],
            "source": "Local Roadmap KB",
            "roadmap": rm,
            "topic_slug": slug,
            "weight": 1.35,
            "bm25": round(float(bm), 4),
        })
    # Prefer trademark-stripped AI-native canonical KB (FEQ-CanonFact/v1), else raw URLs KB
    env_c = os.environ.get("FEQ_CANON_KB_PATH", "").strip()
    canon_db = Path(env_c) if env_c else (path.parent / "roadmap_canon_kb.sqlite")
    if canon_db.exists():
        cconn = sqlite3.connect(f"file:{canon_db.resolve().as_posix()}?mode=ro", uri=True)
        try:
            crows = cconn.execute(
                "SELECT d.track, d.concept, d.canon_dsl, bm25(canon_fts, 1.5, 3.0, 1.0) AS score "
                "FROM canon_fts JOIN canon_docs d ON canon_fts.rowid = d.rowid "
                "WHERE canon_fts MATCH ? ORDER BY score LIMIT ?",
                (fts_q, int(top_k)),
            ).fetchall()
            for tr, concept, dsl, bm in crows:
                out.append({
                    "title": f"[{tr}] {concept}",
                    "url": "",
                    "text": dsl[:600],
                    "snippet": dsl[:320],
                    "source": "Local CanonFact KB",
                    "roadmap": tr,
                    "weight": 1.45,
                    "bm25": round(float(bm), 4),
                })
        except sqlite3.Error:
            pass
        finally:
            cconn.close()
        return out[: max(1, int(top_k) * 2)]

    # Fallback companion 21,646-URL harvested technical docs FTS5 DB (personal offline KB)
    env_u = os.environ.get("FEQ_ROADMAP_URLS_KB_PATH", "").strip()
    url_db = Path(env_u) if env_u else (path.parent / "roadmap_urls_kb.sqlite")
    if url_db.exists():
        uconn = sqlite3.connect(f"file:{url_db.resolve().as_posix()}?mode=ro", uri=True)
        try:
            urows = uconn.execute(
                "SELECT p.url, p.host, p.roadmap, p.title, p.clean_text, "
                "bm25(pages_fts, 1.5, 1.0, 2.0, 3.0, 1.0) AS score "
                "FROM pages_fts JOIN pages p ON pages_fts.rowid = p.rowid "
                "WHERE pages_fts MATCH ? AND p.status IN ('ok_html','ok_markdown','ok_video_oembed') "
                "ORDER BY score LIMIT ?",
                (fts_q, int(top_k)),
            ).fetchall()
            for u, host, rm, title, ctxt, bm in urows:
                out.append({
                    "title": f"[{rm} | {host}] {title}",
                    "url": u,
                    "text": ctxt[:600],
                    "snippet": ctxt[:320],
                    "source": "Local Roadmap URLs KB",
                    "roadmap": rm,
                    "host": host,
                    "weight": 1.40,
                    "bm25": round(float(bm), 4),
                })
        except sqlite3.Error:
            pass
        finally:
            uconn.close()
    return out[: max(1, int(top_k) * 2)]


def _self_test() -> int:
    # 1. LaTeX cleanup
    cl = clean_latex(r"Compute $\frac{1}{2} + \operatorname{Hom}_{\mathbb{R}}(V, W)$ for H_2O and \alpha.")
    assert "1/2" in cl and "Hom" in cl and "H2O" in cl and "alpha" in cl and "$" not in cl, cl
    print("LATEX_CLEAN_TEST: PASS ->", cl)

    # 2. MC parsing
    q_mc = "Which invariant detects exotic spheres in dimension 7?\n\nAnswer Choices:\nA. Euler characteristic\nB. Casson invariant\nC. Eells-Kuiper invariant\nD. Signature modulo 8"
    stem, opts = extract_mc_options(q_mc)
    assert "exotic spheres" in stem and len(opts) == 4 and opts[2]["label"] == "C" and "Eells-Kuiper" in opts[2]["text"], (stem, opts)
    print("MC_PARSE_TEST: PASS ->", len(opts), "choices")

    # 3. Anti-contamination filter
    assert is_contaminated("Benchmark from cais/hle dataset")
    assert is_contaminated("See https://huggingface.co/datasets/cais/hle-diamond")
    assert is_contaminated("canary hle:3r2s:26b5c67b")
    assert is_contaminated("Humanity's Last Exam leaderboard")
    assert not is_contaminated("Casson invariant of the Poincare homology sphere")
    print("ANTI_CONTAMINATION_TEST: PASS")

    # 4. Live MC + Short-Answer Option-RAG checks
    rag = FastOptionRAG()
    r_mc = rag.search(q_mc, allow_se=False)
    assert r_mc["ok"] and r_mc["latency_ms"] < 2800 and len(r_mc["passages"]) >= 2, r_mc
    assert r_mc["contamination_blocked"] == 0 or all(not is_contaminated(p["text"], p["url"]) for p in r_mc["passages"])
    top2_labels = [c["label"] for c in r_mc["candidate_options"][:2]]
    assert "C" in top2_labels, f"Expected C (Eells-Kuiper) in top-2, got {r_mc['candidate_options'][:3]}"
    print(f"LIVE_MC_TEST: PASS -> {r_mc['latency_ms']}ms conf={r_mc['evidence_confidence']} docs={r_mc['doc_count']} top2={[(c['label'], c['text'][:24]) for c in r_mc['candidate_options'][:2]]}")

    r_sa = rag.search("What is the Casson invariant of the Poincare homology sphere?", allow_se=False)
    assert r_sa["ok"] and r_sa["latency_ms"] < 3500 and len(r_sa["passages"]) >= 1, r_sa
    print(f"LIVE_SA_TEST: PASS -> {r_sa['latency_ms']}ms conf={r_sa['evidence_confidence']} cands={[c['text'] for c in r_sa['candidate_options'][:4]]}")

    print("OPTION_RAG_SELF_TEST: PASS")
    return 0


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        raise SystemExit(_self_test())
    if len(sys.argv) > 1:
        rag = FastOptionRAG()
        out = rag.search(" ".join(sys.argv[1:]), allow_se=False)
        print(json.dumps(out, indent=2, ensure_ascii=False))
    else:
        raise SystemExit(_self_test())
