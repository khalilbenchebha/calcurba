"""PDF export of the programming note (fpdf2, no browser required)."""

from __future__ import annotations

from collections.abc import Sequence
from pathlib import Path

from fpdf import FPDF

from reporting.context import ReportContext

FONT_CANDIDATES = [
    (Path("C:/Windows/Fonts/arial.ttf"), Path("C:/Windows/Fonts/arialbd.ttf")),
    (Path("C:/Windows/Fonts/segoeui.ttf"), Path("C:/Windows/Fonts/segoeuib.ttf")),
    (
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
    ),
    (Path("/Library/Fonts/Arial.ttf"), Path("/Library/Fonts/Arial Bold.ttf")),
]

_REPLACEMENTS = {
    "\u202f": " ",
    "\u00a0": " ",
    "\u2212": "-",
    "\u2013": "-",
    "\u2014": "-",
    "\u2019": "'",
    "\u201c": '"',
    "\u201d": '"',
    "\u0153": "oe",
    "\u0152": "OE",
}


def _safe(text: str) -> str:
    for old, new in _REPLACEMENTS.items():
        text = text.replace(old, new)
    try:
        text.encode("latin-1")
        return text
    except UnicodeEncodeError:
        return text.encode("latin-1", "replace").decode("latin-1")


class _ReportPDF(FPDF):
    report_family: str = "Helvetica"

    def footer(self) -> None:
        self.set_y(-14)
        self.set_font("Helvetica", "I", 7)
        self.set_text_color(110, 110, 110)
        self.cell(
            0,
            5,
            _safe(
                "Calculatrice de l'urbaniste — outil pédagogique de pré-dimensionnement. "
                "Ne remplace pas un PLU ni une étude de faisabilité."
            ),
            align="C",
        )
        self.set_y(-9)
        self.cell(0, 5, f"Page {self.page_no()}", align="C")


def _configure_font(pdf: _ReportPDF) -> tuple[str, bool]:
    for regular, bold in FONT_CANDIDATES:
        if regular.is_file():
            try:
                pdf.add_font("Report", "", str(regular))
                pdf.add_font("Report", "B", str(bold if bold.is_file() else regular))
                return "Report", True
            except (OSError, RuntimeError):
                continue
    return "Helvetica", False


def _heading(pdf: _ReportPDF, text: str, level: int = 1) -> None:
    pdf.ln(3)
    pdf.set_text_color(31, 55, 80)
    pdf.set_font(pdf.report_family, "B", 14 if level == 1 else 11)
    pdf.multi_cell(0, 7, _safe(text), new_x="LMARGIN", new_y="NEXT")
    pdf.set_draw_color(180, 190, 200)
    pdf.line(pdf.l_margin, pdf.get_y(), pdf.w - pdf.r_margin, pdf.get_y())
    pdf.ln(2)
    pdf.set_text_color(30, 30, 30)


def _paragraph(pdf: _ReportPDF, text: str, size: float = 9.5) -> None:
    pdf.set_font(pdf.report_family, "", size)
    pdf.multi_cell(0, 5, _safe(text), new_x="LMARGIN", new_y="NEXT")
    pdf.ln(1)


def _table(
    pdf: _ReportPDF,
    headers: list[str],
    rows: Sequence[tuple[str, ...]],
    widths: list[float],
) -> None:
    pdf.set_font(pdf.report_family, "B", 8.5)
    pdf.set_fill_color(235, 240, 245)
    pdf.set_text_color(31, 55, 80)
    for header, width in zip(headers, widths, strict=True):
        pdf.cell(width, 6, header, border="B", fill=True)
    pdf.ln(6)
    pdf.set_font(pdf.report_family, "", 8.5)
    pdf.set_text_color(30, 30, 30)
    for index, row in enumerate(rows):
        if pdf.get_y() > pdf.h - 28:
            pdf.add_page()
        if index % 2 == 0:
            pdf.set_fill_color(249, 250, 252)
            fill = True
        else:
            fill = False
        for value, width in zip(row, widths, strict=True):
            pdf.cell(width, 5.5, value, border="B", fill=fill)
        pdf.ln(5.5)
    pdf.ln(2)


def build_pdf(context: ReportContext) -> bytes:
    pdf = _ReportPDF(format="A4")
    pdf.set_margins(18, 18, 18)
    pdf.set_auto_page_break(True, margin=20)
    family, _unicode = _configure_font(pdf)
    pdf.report_family = family
    pdf.add_page()

    pdf.set_text_color(31, 55, 80)
    pdf.set_font(family, "B", 20)
    pdf.multi_cell(
        0, 9, "Calculatrice de l'urbaniste", new_x="LMARGIN", new_y="NEXT"
    )
    pdf.set_font(family, "", 11)
    pdf.set_text_color(70, 80, 90)
    pdf.multi_cell(0, 6, _safe(context.title), new_x="LMARGIN", new_y="NEXT")
    pdf.set_font(family, "", 8.5)
    pdf.multi_cell(0, 5, _safe(context.subtitle), new_x="LMARGIN", new_y="NEXT")
    pdf.ln(4)

    _heading(pdf, "1. Hypothèses de calcul")
    _table(
        pdf,
        ["Paramètre", "Valeur"],
        context.input_rows(),
        [95, 77],
    )

    _heading(pdf, "2. Résultats du pré-dimensionnement")
    _table(
        pdf,
        ["Indicateur", "Valeur"],
        [(label, value) for label, value, _unit in context.result_rows()],
        [95, 77],
    )

    _heading(pdf, "3. Bilan foncier")
    _table(
        pdf,
        ["Affectation", "Surface", "Part du site"],
        context.balance_rows(),
        [85, 44, 43],
    )

    _heading(pdf, "4. Contrôles de cohérence")
    findings = context.finding_rows()
    if not findings:
        _paragraph(pdf, "Aucune alerte déclenchée par le profil actif.")
    else:
        severity = {"error": "Erreur", "warning": "Avertissement", "info": "Information"}
        for finding in findings:
            pdf.set_font(family, "B", 9)
            pdf.multi_cell(
                0,
                5,
                f"{severity.get(finding['severity'], finding['severity'])} — {finding['title']}",
                new_x="LMARGIN",
                new_y="NEXT",
            )
            pdf.set_font(family, "", 9)
            pdf.multi_cell(
                0, 4.8, finding["message"], new_x="LMARGIN", new_y="NEXT"
            )
            pdf.ln(1)

    _heading(pdf, "5. Lecture pédagogique")
    for section in context.commentary.sections:
        pdf.set_font(family, "B", 9.5)
        pdf.multi_cell(0, 5, section.title, new_x="LMARGIN", new_y="NEXT")
        pdf.set_font(family, "", 9)
        pdf.multi_cell(0, 4.8, section.text, new_x="LMARGIN", new_y="NEXT")
        pdf.ln(1)
    for recommendation in context.commentary.recommendations:
        pdf.set_font(family, "B", 9.5)
        pdf.multi_cell(
            0,
            5,
            f"Recommandation — {recommendation.title}",
            new_x="LMARGIN",
            new_y="NEXT",
        )
        pdf.set_font(family, "", 9)
        pdf.multi_cell(
            0, 4.8, recommendation.text, new_x="LMARGIN", new_y="NEXT"
        )
        pdf.ln(1)

    _heading(pdf, "6. Formules appliquées")
    _table(
        pdf,
        ["Formule", "Expression", "Substitution"],
        [
            (label, expression, substituted)
            for label, expression, substituted, _ in context.formula_rows()
        ],
        [48, 55, 69],
    )

    _heading(pdf, "7. Sources, méthode et limites")
    source = context.profile.profile.source
    _paragraph(
        pdf,
        f"Source de référence : {source.author}, {source.title}, {source.publisher}, "
        f"{source.year}.",
    )
    _paragraph(pdf, context.profile.profile.disclaimer)
    _paragraph(
        pdf,
        "Les références de page de l'ouvrage source restent à vérifier avant tout "
        "usage académique. Cette note ne constitue ni un avis réglementaire ni une "
        "étude de faisabilité.",
    )
    return bytes(pdf.output())
