"""DOCX export of the programming note."""

from __future__ import annotations

from collections.abc import Sequence
from io import BytesIO

from docx import Document
from docx.document import Document as DocumentObject
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Pt, RGBColor

from reporting.context import ReportContext


def _table(
    document: DocumentObject,
    headers: list[str],
    rows: Sequence[tuple[str, ...]],
) -> None:
    table = document.add_table(rows=1, cols=len(headers))
    try:
        table.style = "Light Grid Accent 1"
    except KeyError:
        table.style = "Table Grid"
    header_cells = table.rows[0].cells
    for index, header in enumerate(headers):
        header_cells[index].text = header
        for paragraph in header_cells[index].paragraphs:
            for run in paragraph.runs:
                run.bold = True
    for row in rows:
        cells = table.add_row().cells
        for index, value in enumerate(row):
            cells[index].text = value
    document.add_paragraph()


def build_docx(context: ReportContext) -> bytes:
    document = Document()
    styles = document.styles
    normal = styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(10)

    title = document.add_heading("Calculatrice de l'urbaniste", level=0)
    title.alignment = WD_ALIGN_PARAGRAPH.LEFT

    paragraph = document.add_paragraph(context.title)
    paragraph.runs[0].bold = True
    subtitle = document.add_paragraph(context.subtitle)
    subtitle.runs[0].font.size = Pt(9)
    subtitle.runs[0].font.color.rgb = RGBColor(90, 100, 110)

    document.add_heading("1. Hypothèses de calcul", level=1)
    _table(document, ["Paramètre", "Valeur"], context.input_rows())

    document.add_heading("2. Résultats du pré-dimensionnement", level=1)
    _table(
        document,
        ["Indicateur", "Valeur"],
        [(label, value) for label, value, _unit in context.result_rows()],
    )

    document.add_heading("3. Bilan foncier", level=1)
    _table(
        document,
        ["Affectation", "Surface", "Part du site"],
        context.balance_rows(),
    )

    document.add_heading("4. Contrôles de cohérence", level=1)
    findings = context.finding_rows()
    if not findings:
        document.add_paragraph("Aucune alerte déclenchée par le profil actif.")
    else:
        severity = {"error": "Erreur", "warning": "Avertissement", "info": "Information"}
        for finding in findings:
            paragraph = document.add_paragraph()
            run = paragraph.add_run(
                f"{severity.get(finding['severity'], finding['severity'])} — "
                f"{finding['title']}"
            )
            run.bold = True
            document.add_paragraph(finding["message"])

    document.add_heading("5. Lecture pédagogique", level=1)
    for section in context.commentary.sections:
        document.add_heading(section.title, level=2)
        document.add_paragraph(section.text)
    for recommendation in context.commentary.recommendations:
        document.add_heading(f"Recommandation — {recommendation.title}", level=2)
        document.add_paragraph(recommendation.text)

    document.add_heading("6. Formules appliquées", level=1)
    _table(
        document,
        ["Formule", "Expression", "Substitution"],
        [
            (label, expression, substituted)
            for label, expression, substituted, _source in context.formula_rows()
        ],
    )

    document.add_heading("7. Sources, méthode et limites", level=1)
    source = context.profile.profile.source
    document.add_paragraph(
        f"Source de référence : {source.author}, {source.title}, {source.publisher}, "
        f"{source.year}."
    )
    document.add_paragraph(context.profile.profile.disclaimer)
    document.add_paragraph(
        "Les références de page de l'ouvrage source restent à vérifier avant tout "
        "usage académique. Cette note ne constitue ni un avis réglementaire ni une "
        "étude de faisabilité."
    )

    footer = document.sections[0].footer
    footer_paragraph = footer.paragraphs[0]
    footer_paragraph.text = (
        "Calculatrice de l'urbaniste — outil pédagogique. Ne remplace pas un PLU."
    )
    footer_paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER

    buffer = BytesIO()
    document.save(buffer)
    return buffer.getvalue()
